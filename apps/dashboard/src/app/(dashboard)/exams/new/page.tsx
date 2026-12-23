"use client"
import { useSearchParams } from 'next/navigation';
import NewExamEditor from '@/features/Exams/paper/components/NewExamEditor';

/**
 * Évaluations › Examens › Créer: the exam builder, its first tab the exam's form.
 * `?class=` is the Files folder it was opened from.
 */
export default function NewExam() {
  const search = useSearchParams();
  return <NewExamEditor initialClass={search.get('class') ?? undefined} />;
}
