import { localDateInput } from 'najm-kit/format';

export function getCurrentAcademicYear(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = month >= 8 ? year : year - 1;
  return `${start}-${start + 1}`;
}

export function getAcademicYearMonths(year: string): string[] {
  const startYear = Number(year.split('-')[0]);
  const months: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(startYear, 8 + i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

export function shiftLocalISODate(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localDateInput(date);
}

/**
 * The last day of the year `years` from now, as YYYY-MM-DD: how far ahead a
 * date picker offers a date that lies in the future (a licence's expiry), its
 * years otherwise ending at the current one.
 */
export function yearsAheadISODate(years: number, now: Date = new Date()): string {
  return `${now.getFullYear() + years}-12-31`;
}
