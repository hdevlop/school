import { ROUTINE_DAYS } from '@sms/contracts/routines';
import { routineDayLabel } from '@/features/ClassRoutines/utils/labels';
import { NO_STAFF } from './dutyRosterSchemas';

type Translate = (key: string, params?: Record<string, unknown> | null) => string;

export const dutyDayItems = (t: Translate) => ROUTINE_DAYS.map((day) => ({ value: day, label: routineDayLabel(day, t) }));

type Candidate = { staffId: string; staffName: string };

/**
 * Active staff to choose from, plus anyone the cell already holds who is no
 * longer active, so opening a cell never silently drops them.
 */
export function dutyStaffItems(t: Translate, candidates: readonly Candidate[], stored: readonly { id: string; name: string }[] = []) {
  const items = candidates.map((candidate) => ({ value: candidate.staffId, label: candidate.staffName }));
  const known = new Set(items.map((item) => item.value));
  return [
    { value: NO_STAFF, label: t('dutyRosters.ui.placeholders.nobody') },
    ...items,
    ...stored.filter((member) => !known.has(member.id)).map((member) => ({ value: member.id, label: member.name })),
  ];
}
