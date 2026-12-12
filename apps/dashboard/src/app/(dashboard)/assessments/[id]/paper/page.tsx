"use client"
import { useParams, useSearchParams } from 'next/navigation';
import ExamPaperBuilder from '@/features/Exams/paper/components/ExamPaperBuilder';

/** Évaluations › the assessment's paper, written in the exam builder. */
function AssessmentPaper() {
  const { id } = useParams<{ id: string }>();
  // What the assessment's creation chose for its first paper (`?points=1`).
  const search = useSearchParams();
  const start = { showPoints: search.has('points') ? search.get('points') === '1' : null };
  return <ExamPaperBuilder examId={id} start={start} owner="assessments" />;
}

export default AssessmentPaper;
