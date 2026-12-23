import { requirePageAccess } from '@/shared/requirePageAccess';

/** The exam builder on an assessment's paper: nested in the assessments' layout, so both rules apply. */
export default async function PageLayout({ children }: { children: React.ReactNode }) {
  await requirePageAccess('assessmentPapers');
  return children;
}
