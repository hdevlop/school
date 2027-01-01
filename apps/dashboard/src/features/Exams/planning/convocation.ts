import { foldSubjectName, type ExamPlanningEntry } from '@sms/contracts';
import { LETTERHEAD_CSS, MINISTRY_EMBLEM, paperFontFaces } from '@/features/Exams/paper/config/paperLetterhead';
import { FINAL_EXAMS, type Candidate, type CandidateLevel } from '@/features/Students/config/candidateList';
import { escapePrintHtml, safePrintImageUrl } from '@/shared/schoolPrintDocument';

/** A student called to the exam, with their row in the candidates' list. */
export type CalledCandidate = Pick<Candidate, 'code' | 'fullName'> & { number: number };

type TimedEntry = Pick<ExamPlanningEntry, 'date' | 'subject'> & { startTime: string; endTime: string };
type ConvocationDay = { date: string; morning: TimedEntry[]; afternoon: TimedEntry[] };

export type ConvocationOptions = {
  schoolName: string;
  schoolLogo?: string | null;
  assetOrigin: string;
  /** The level, for its June exam; left out, the local exam. */
  final?: CandidateLevel;
  /** The Arabic name School gives a subject, when it has one. */
  subjects?: ReadonlyArray<{ name: string; nameAr?: string | null }>;
};

/** A subject starting at noon or later is sat in the afternoon. */
const AFTERNOON = '12:00';
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

/** The ministry's names, for subjects School holds in French only. */
const ARABIC_SUBJECTS: ReadonlyArray<[arabic: string, ...names: string[]]> = [
  ['اللغة العربية', 'العربية', 'arabe', 'langue arabe'],
  ['اللغة الفرنسية', 'français', 'langue française'],
  ['اللغة الإنجليزية', 'anglais', 'langue anglaise'],
  ['الرياضيات', 'mathématiques', 'maths', 'math'],
  ['العلوم الفيزيائية', 'physique-chimie', 'physique chimie', 'sciences physiques', 'pc'],
  ['علوم الحياة والأرض', 'sciences de la vie et de la terre', 'svt'],
  ['النشاط العلمي', 'éveil scientifique', 'activité scientifique', 'activités scientifiques'],
  ['الاجتماعيات', 'histoire-géographie', 'histoire géographie', 'histoire-géo'],
  ['التربية الإسلامية', 'éducation islamique'],
  ['المعلوميات', 'informatique'],
];

/** A subject as the Arabic page names it: School's Arabic name, the ministry's, or as Planning has it. */
export function convocationSubject(name: string, subjects: ConvocationOptions['subjects'] = []) {
  const key = foldSubjectName(name);
  return subjects.find(subject => foldSubjectName(subject.name) === key)?.nameAr?.trim()
    || ARABIC_SUBJECTS.find(([, ...names]) => names.some(other => foldSubjectName(other) === key))?.[0]
    || name.trim();
}

/** The exams the page cannot place: no day yet, or no start or end time. */
export const convocationGaps = (entries: readonly ExamPlanningEntry[]) =>
  entries.filter(entry => entry.toPlace || !entry.startTime || !entry.endTime);

/** The exams day by day, each day's morning and afternoon in order of time. */
export function convocationDays(entries: readonly ExamPlanningEntry[]): ConvocationDay[] {
  const timed = entries.filter((entry): entry is ExamPlanningEntry & TimedEntry => !entry.toPlace && !!entry.startTime && !!entry.endTime)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return [...new Set(timed.map(entry => entry.date))].map(date => {
    const day = timed.filter(entry => entry.date === date);
    return { date, morning: day.filter(entry => entry.startTime < AFTERNOON), afternoon: day.filter(entry => entry.startTime >= AFTERNOON) };
  });
}

/**
 * الاستدعاء: one A4 page per student with their exam number and the exam's
 * timetable, under the exam papers' own header. Always in Arabic, as the
 * school hands it out. The June exam is numbered outside the school, so that
 * number is left to write in, never the row in the school's own list. So is
 * its exam centre: the directorate may send the pupils to another school.
 */
export function buildConvocations(candidates: readonly CalledCandidate[], entries: readonly ExamPlanningEntry[], options: ConvocationOptions): string {
  const e = escapePrintHtml;
  const logo = safePrintImageUrl(options.schoolLogo, options.assetOrigin);
  const days = convocationDays(entries);
  const exam = options.final ? FINAL_EXAMS[options.final] : { ar: 'الامتحان الموحد على صعيد المؤسسة', fr: 'Examen normalisé local' };
  const session = days.length ? `Session : ${MONTHS[Number(days[0].date.slice(5, 7)) - 1]} ${days[0].date.slice(0, 4)}` : '';
  const cells = (entry?: TimedEntry) => entry
    ? `<td class="subject"><bdi>${e(convocationSubject(entry.subject, options.subjects))}</bdi></td><td><bdi dir="ltr">${e(entry.startTime)}</bdi></td><td><bdi dir="ltr">${e(entry.endTime)}</bdi></td>`
    : '<td></td><td></td><td></td>';
  const rows = days.map(({ date, morning, afternoon }) => {
    const count = Math.max(morning.length, afternoon.length);
    const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
    return `<tbody>${Array.from({ length: count }, (_, index) => `<tr>${index ? '' : `<th class="day" rowspan="${count}">${weekday}<br><bdi dir="ltr">${e(date.replaceAll('-', '/'))}</bdi></th>`}${cells(morning[index])}${cells(afternoon[index])}</tr>`).join('')}</tbody>`;
  }).join('');
  const header = `<header class="lh">
<div class="lh-side"><img class="ministry" src="${e(safePrintImageUrl(MINISTRY_EMBLEM, options.assetOrigin))}" alt=""></div>
<div class="lh-title"><h2>${exam.ar}</h2><h3 dir="ltr">${exam.fr}</h3>${session ? `<span class="pill" dir="ltr">${session}</span>` : ''}</div>
<div class="lh-side">${logo ? `<img class="school-logo" src="${e(logo)}" alt="">` : `<span class="lh-note school">${e(options.schoolName)}</span>`}</div>
</header>`;
  const table = `<table><colgroup><col style="width:16%"><col style="width:22%"><col style="width:10%"><col style="width:10%"><col style="width:22%"><col style="width:10%"><col style="width:10%"></colgroup>
<thead><tr><th rowspan="3">التاريخ</th><th colspan="3">الفترة الصباحية</th><th colspan="3">فترة ما بعد الزوال</th></tr>
<tr><th rowspan="2">المادة</th><th colspan="2">التوقيت</th><th rowspan="2">المادة</th><th colspan="2">التوقيت</th></tr>
<tr><th>من</th><th>إلى</th><th>من</th><th>إلى</th></tr></thead>${rows}</table>`;
  const pages = candidates.map(candidate => `<main class="exam-paper">${header}
<dl class="student"><div><dt>اسم التلميذ الكامل:</dt><dd><bdi>${e(candidate.fullName)}</bdi></dd></div><div><dt>رقم التلميذ:</dt><dd><bdi dir="ltr">${e(candidate.code)}</bdi></dd></div>
<div><dt>رقم الامتحان:</dt><dd>${options.final ? '<span class="blank"></span>' : candidate.number}</dd></div>${options.final ? '<div><dt>مركز الامتحان:</dt><dd><span class="blank"></span></dd></div>' : ''}</dl>
${table}</main>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${exam.fr}</title><style>
${paperFontFaces(options.assetOrigin)}
${LETTERHEAD_CSS}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{color-scheme:light}body{margin:0;background:#fff}
.exam-paper{padding:10mm 9mm;color:#111;font:12pt/1.35 var(--paper-font,serif)}
.exam-paper+.exam-paper{break-before:page}
.student{display:grid;grid-template-columns:3fr 2fr;gap:3mm 8mm;margin:8mm 0;font-size:13pt}
.student div{display:flex;gap:2mm;min-width:0}.student dt{font-weight:700;white-space:nowrap}.student dd{margin:0;min-width:0}
.student .blank{display:block;width:32mm;height:1.1em;border-bottom:.9pt dotted #374151}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{border:.75pt solid #1f2937;padding:1mm 1.2mm;text-align:center;vertical-align:middle;line-height:1.3;overflow-wrap:anywhere}
thead th{height:9mm;background:#dbe7f5;font-weight:700}td{height:15mm}th.day{background:#f1f6fc}td.subject{font-weight:700}
tbody{break-inside:avoid}
@page{size:A4 portrait;margin:0}
</style></head><body>${pages}</body></html>`;
}
