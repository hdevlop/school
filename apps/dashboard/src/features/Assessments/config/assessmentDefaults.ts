import type { AssessmentStatus, AssessmentType } from '@sms/contracts';

/** What a new assessment starts with, in its form and where it is created without one (an imported paper). */
export const NEW_ASSESSMENT = { type: 'mock', duration: 60, totalMarks: 100, status: 'scheduled' } as const satisfies {
  type: AssessmentType; duration: number; totalMarks: number; status: AssessmentStatus;
};
export const passingMarksOf = (totalMarks: number) => totalMarks / 2;
