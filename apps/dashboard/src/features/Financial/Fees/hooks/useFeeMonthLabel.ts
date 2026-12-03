import { useCallback } from 'react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';

/** Names a `YYYY-MM` month in the interface language ("Oct" or "October"). */
export function useFeeMonthLabel(style: 'short' | 'long' = 'short') {
  const { displayDate } = useSchoolFormat();
  // Mid-month, so no time zone moves the day into a neighbouring month.
  return useCallback((month: string) => displayDate(`${month}-15`, { month: style }), [displayDate, style]);
}
