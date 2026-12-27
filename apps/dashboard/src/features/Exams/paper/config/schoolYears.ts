/** « 2026/2027 »: two years that follow each other, not a fraction nor part of a date. */
const YEARS = /(?<![\d/])(\d{4})\/(\d{4})(?![\d/])/gu;

/** The school years written in these words, wherever they stand. */
export const schoolYears = (text: string) => Array.from(text.matchAll(YEARS))
  .map((match) => ({ start: match.index, end: match.index + match[0].length, first: Number(match[1]), last: Number(match[2]) }))
  .filter(({ first, last }) => first >= 1900 && first <= 2100 && Math.abs(first - last) === 1);

/** Whether the fraction found from `start` to `end` is a school year alone on its line, or after its label: as najm-editor tells them on the sheet. */
export const isSchoolYear = (text: string, start: number, end: number) =>
  schoolYears(text).some((years) => years.start === start && years.end === end) && /(?:^|[:：])\s*$/u.test(text.slice(0, start)) && !text.slice(end).trim();
