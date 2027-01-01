'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { ExamPaper } from '@sms/contracts';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear, yearScopedKey } from '@/features/AcademicYears/utils/yearScope';
import { assessmentCopyInput } from '@/features/Assessments/config/assessmentCopy';
import * as assessmentApi from '@/services/assessmentApi';
import * as examApi from '@/services/examApi';
import { examCopyInput, type CopiedExam } from '../../config/examCopy';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';

/**
 * Enregistrer sous: another exam, or assessment, under a name of its own, with
 * a copy of the paper, then opened. The one it is copied from does not change.
 * One made whose paper was then not saved is not made a second time.
 */
export function usePaperCopy(owner: PaperOwner, ids: readonly string[]) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const scope = useAcademicYearScope();
  const [copying, setCopying] = useState(false);
  const made = useRef<{ id: string; title: string } | null>(null);

  const copy = async (title: string, paper: ExamPaper) => {
    setCopying(true);
    try {
      const id = await withAcademicYear(scope.academicYear, async () => {
        if (made.current?.title !== title) {
          const created = owner === 'exams'
            // A Planning exam is one for each section the paper is written for.
            ? await examApi.createExamApi(examCopyInput(await plannedExam(ids), title))
            : await assessmentApi.createAssessmentApi(assessmentCopyInput((await assessmentApi.getAssessmentByIdApi(ids[0])).data, title));
          made.current = { id: created.data.id, title };
        }
        await PAPER_OWNERS[owner].savePaper({ id: made.current.id, paper, revision: { updatedAt: null } });
        return made.current.id;
      });
      void queryClient.invalidateQueries({ queryKey: yearScopedKey(owner, scope), exact: true });
      router.push(PAPER_OWNERS[owner].paperPath(id));
    } finally {
      setCopying(false);
    }
  };
  return { copy, copying };
}

async function plannedExam(ids: readonly string[]): Promise<CopiedExam> {
  const members: CopiedExam[] = [];
  for (const id of ids) members.push((await examApi.getExamByIdApi(id)).data);
  return { ...members[0], members };
}
