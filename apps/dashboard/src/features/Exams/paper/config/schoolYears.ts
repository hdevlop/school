/** « 2026/2027 »: two years that follow each other, not a fraction nor part of a date. */
const YEARS = /(?<![\d/])(\d{4})\/(\d{4})(?![\d/])/gu;

/** The school years written in these words, wherever they stand. */
export const schoolYears = (text: string) => Array.from(text.matchAll(YEARS))
  .map((match) => ({ start: match.index, end: match.index + match[0].length, first: Number(match[1]), last: Number(match[2]) }))
  .filter(({ first, last }) => first >= 1900 && first <= 2100 && Math.abs(first - last) === 1);

/** Words a school year follows, a colon after them or not: « السنة الدراسية : », « الموسم », « année scolaire ». */
const YEARS_LABEL = /(?:(?<!\p{L})(?:ال)?(?:سنة|موسم)(?:\s+(?:ال)?دراسية?)?|(?<!\p{L})(?:ال)?عام\s+(?:ال)?دراسي|ann[ée]e\s+scolaire)\s*[:：]?\s*[(«]?\s*$/iu;
/** A sign and a number after them: a calculation goes on. */
const CALCULATED = /^\s*[+\-−–×x*÷=<>^]\s*[\d(]/iu;

/** Whether the two years from `start` to `end` can only be a school year: alone on their line, or after words that say it, with no calculation after them. */
export function isYearsLabel(text: string, start: number, end: number): boolean {
  const before = text.slice(0, start).split(/[\n\v\f]/u).at(-1)!.replace(/[\p{M}ـ]/gu, '');
  const after = text.slice(end).split(/[\n\v\f]/u)[0];
  return (!before.trim() && !after.trim()) || (YEARS_LABEL.test(before) && !CALCULATED.test(after));
}

/** Whether the fraction found from `start` to `end` is a school year: alone on its line, after its label, or after words that say it. As najm-editor tells them on the sheet. */
export const isSchoolYear = (text: string, start: number, end: number) =>
  schoolYears(text).some((years) => years.start === start && years.end === end)
  && ((/(?:^|[:：])\s*$/u.test(text.slice(0, start)) && !text.slice(end).trim()) || isYearsLabel(text, start, end));
