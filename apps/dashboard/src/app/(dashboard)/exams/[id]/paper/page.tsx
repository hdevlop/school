"use client"
import { useParams } from 'next/navigation';
import ExamPaperBuilder from '@/features/Exams/paper/components/ExamPaperBuilder';

function ExamPaper() {
  const { id } = useParams<{ id: string }>();
  return <ExamPaperBuilder examId={id} />;
}

export default ExamPaper;
