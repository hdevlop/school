"use client"
import { useParams, useSearchParams } from 'next/navigation';
import ExamPaperBuilder, { paperViewOf } from '@/features/Exams/paper/components/ExamPaperBuilder';

function ExamPaper() {
  const { id } = useParams<{ id: string }>();
  // What the exam's creation chose for its first paper (`?points=1`).
  const search = useSearchParams();
  const start = { showPoints: search.has('points') ? search.get('points') === '1' : null };
  return <ExamPaperBuilder examId={id} start={start} view={paperViewOf(search)} />;
}

export default ExamPaper;
