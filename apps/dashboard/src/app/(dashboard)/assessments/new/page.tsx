"use client"
import NewExamEditor from '@/features/Exams/paper/components/NewExamEditor';

/** Évaluations › Créer: the exam builder, its first tab the assessment's form. */
export default function NewAssessment() {
  return <NewExamEditor owner="assessments" />;
}
