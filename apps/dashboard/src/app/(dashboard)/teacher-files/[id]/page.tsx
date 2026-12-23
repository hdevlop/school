import LessonEditor from '@/features/TeacherFiles/components/LessonEditor';

/** Documents › Divers › a lesson written in the app. */
export default async function Lesson({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LessonEditor id={id} />;
}
