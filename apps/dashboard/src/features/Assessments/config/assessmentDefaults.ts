import type { AssessmentStatus, AssessmentType } from '@sms/contracts';

/** What a new assessment starts with, in its form and where it is created without one (an imported paper). Its marks follow its class (`defaultTotalMarks`). */
export const NEW_ASSESSMENT = { type: 'mock', duration: 60, status: 'scheduled' } as const satisfies {
  type: AssessmentType; duration: number; status: AssessmentStatus;
};
