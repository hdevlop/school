"use client"
import { useSearchParams } from 'next/navigation';
import NewExamEditor from '@/features/Exams/paper/components/NewExamEditor';

/**
 * Évaluations › Créer: the exam builder, its first tab the assessment's form.
 * `?class=` is the Files folder it was opened from.
 */
export default function NewAssessment() {
  const search = useSearchParams();
  return <NewExamEditor owner="assessments" initialClass={search.get('class') ?? undefined} />;
}
