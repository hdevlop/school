import { toAppClassName, toArabicClassName, toOfficialClassName, type MassarLetterhead } from '@sms/contracts';
import { LETTERHEAD_CSS, MINISTRY_EMBLEM, paperFontFaces } from '@/features/Exams/paper/config/paperLetterhead';
import { escapePrintHtml, safePrintImageUrl } from '@/shared/schoolPrintDocument';
import { isStudentDisabled } from './studentActivity';

/** The levels that sit the local exam, and the certificate it counts for. */
const CERTIFICATES = { '3AC': 'لنيل شهادة السلك الإعدادي', CE6: 'لنيل شهادة الدروس الابتدائية' } as const;
export type CandidateLevel = keyof typeof CERTIFICATES;
/** The June exam of each level: the region's for 3AC, the province's for CE6. */
export const FINAL_EXAMS: Record<CandidateLevel, { ar: string; fr: string }> = {
  '3AC': { ar: 'الامتحان الموحد الجهوي', fr: 'Examen normalisé régional' },
  CE6: { ar: 'الامتحان الموحد الإقليمي', fr: 'Examen normalisé provincial' },
};
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'];
export const CANDIDATE_LEVELS = Object.keys(CERTIFICATES) as CandidateLevel[];

/** The level a class sits the local exam at, by its name in School or in Massar; none when it does not. */
export const candidateLevel = (className: string) => CANDIDATE_LEVELS.find(level => level === toAppClassName(className));
export const sitsLocalExam = (className: string) => !!candidateLevel(className);

/** A teacher given a copy of the list, with their exams' subjects; no name leaves the line to write in. */
export type ListTeacher = { name: string; subjects: string[] };

type CandidateStudent = {
  studentCode?: string | null;
  name?: string | null;
  arabicName?: string | null;
  /** The name as Massar writes it: surname first. */
  massarName?: string | null;
  dateOfBirth?: string | null;
  class?: { name?: string | null } | null;
  enrollment?: { leftOn?: string | null; status?: string } | null;
};

export type Candidate = {
  code: string;
  fullName: string;
  /** Null when the surname cannot be told from the first name: the full name prints undivided. */
  split: { surname: string; firstName: string } | null;
  birthDate: string;
};

export type CandidateListOptions = {
  level: CandidateLevel;
  /** One copy for each, headed with their name and subjects; none prints the list once, for nobody in particular. */
  teachers?: readonly ListTeacher[];
  /** The June exam's first day; left out, the list is the local exam's. */
  finalFrom?: string;
  letterhead: MassarLetterhead | null;
  schoolName: string;
  schoolLogo?: string | null;
  academicYear: string;
  assetOrigin: string;
};

const words = (value: string | null | undefined) => (value ?? '').trim().split(/\s+/).filter(Boolean);

/** Letters typed either way (أ/ا, ى/ي, ة/ه) are the same word. */
const fold = (word: string) => word.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

/**
 * Massar writes the surname first and School the first name first, so where
 * one is the other turned around is where the surname ends. Two words need no
 * second name. Anything else is not guessed.
 */
export function splitCandidateName(massarName?: string | null, arabicName?: string | null): Candidate['split'] {
  const massar = words(massarName);
  const part = (at: number) => ({ surname: massar.slice(0, at).join(' '), firstName: massar.slice(at).join(' ') });
  if (massar.length === 2) return part(1);
  const school = words(arabicName).map(fold).join(' ');
  const folded = massar.map(fold);
  const places = folded.map((_, at) => at).slice(1)
    .filter(at => [...folded.slice(at), ...folded.slice(0, at)].join(' ') === school);
  return places.length === 1 ? part(places[0]) : null;
}

/** Every active student of the level, its sections in one list, by Massar code: a row is the student's exam number. */
export function examCandidates(students: readonly CandidateStudent[], level: string): Candidate[] {
  return students
    .filter(student => toAppClassName(student.class?.name ?? '') === toAppClassName(level) && !isStudentDisabled(student))
    .map(student => ({
      code: student.studentCode ?? '',
      fullName: words(student.massarName || student.arabicName || student.name).join(' '),
      split: splitCandidateName(student.massarName, student.arabicName),
      birthDate: /^\d{4}-\d{2}-\d{2}/.exec(student.dateOfBirth ?? '')?.[0] ?? '',
    }))
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

/** Candidates whose row needs a look before the list is used. */
export const candidatesToCheck = (candidates: readonly Candidate[]) =>
  candidates.filter(candidate => !candidate.split || !candidate.birthDate);

/** The June exam's session is its own month; the local exam is held in January, in the school year's second calendar year. */
export function candidateSession(academicYear: string, finalFrom?: string) {
  if (finalFrom) return `${MONTHS[Number(finalFrom.slice(5, 7)) - 1]} ${finalFrom.slice(0, 4)}`;
  const start = Number(/^\d{4}/.exec(academicYear)?.[0]);
  return start ? `يناير ${start + 1}` : '';
}

/** The rows share one A4 page, tall enough to sign in; a class past about 33 runs on to a second page. */
const TABLE_MM = 205;
/** The teacher's line above the table takes this much of it. */
const TEACHER_MM = 8;
export const candidateRowHeight = (count: number, forTeacher = false) =>
  Math.floor(Math.min(10, Math.max(6.2, (TABLE_MM - (forTeacher ? TEACHER_MM : 0)) / Math.max(1, count))) * 10) / 10;

/**
 * لائحة المرشحين: the ministry's candidate list with a column to sign in, under
 * the exam papers' own header. Always in Arabic, as the ministry's document is.
 */
export function buildCandidateList(candidates: readonly Candidate[], options: CandidateListOptions): string {
  const e = escapePrintHtml;
  const { letterhead, assetOrigin, level: code } = options;
  const logo = safePrintImageUrl(options.schoolLogo, assetOrigin);
  const official = toOfficialClassName(code);
  const level = letterhead?.levels.find(item => item.code === official)?.label || toArabicClassName(code);
  const schoolName = letterhead?.schoolName || options.schoolName;
  const session = candidateSession(options.academicYear, options.finalFrom);
  // « ل » takes the place of the article's alif: الامتحان → للامتحان.
  const title = `لائحة المرشحين ${options.finalFrom ? FINAL_EXAMS[code].ar.replace(/^ال/, 'لل') : 'للامتحان الموحد المحلي'}`;
  const fact = (label: string, value?: string | null, ltr = false) => {
    const shown = words(value).join(' ');
    return `<div><dt>${label}:</dt><dd>${shown ? `<bdi${ltr ? ' dir="ltr"' : ''}>${e(shown)}</bdi>` : '<span class="blank"></span>'}</dd></div>`;
  };
  const rows = candidates.map((candidate, index) => `<tr><td class="number">${index + 1}</td><td><bdi dir="ltr">${e(candidate.code)}</bdi></td>${
    candidate.split
      ? `<td class="name">${e(candidate.split.surname)}</td><td class="name">${e(candidate.split.firstName)}</td>`
      : `<td class="name" colspan="2"><bdi>${e(candidate.fullName)}</bdi></td>`
  }<td><bdi dir="ltr">${e(candidate.birthDate)}</bdi></td><td></td></tr>`).join('');
  const sheet = (teacher: ListTeacher | null) => `<main class="exam-paper">
<header class="lh">
<div class="lh-side"><img class="ministry" src="${e(safePrintImageUrl(MINISTRY_EMBLEM, assetOrigin))}" alt=""></div>
<div class="lh-title"><h2>${title}</h2><h3>${CERTIFICATES[code]}</h3>${session ? `<span class="pill">دورة: ${session}</span>` : ''}</div>
<div class="lh-side">${logo ? `<img class="school-logo" src="${e(logo)}" alt="">` : `<span class="lh-note school">${e(schoolName)}</span>`}</div>
</header>
<dl class="facts">
${fact('الأكاديمية', letterhead?.academy)}${fact('القاعة')}
${fact('المديرية الإقليمية', letterhead?.direction)}${fact('المؤسسة', schoolName)}
${fact('المستوى', level)}${fact('السنة الدراسية', options.academicYear.replace('-', '/'), true)}${teacher ? `
${fact('الأستاذ(ة)', teacher.name)}${fact('المادة', teacher.subjects.join('، '))}` : ''}
</dl>
<table><colgroup><col style="width:7%"><col style="width:17%"><col style="width:21%"><col style="width:19%"><col style="width:15%"><col style="width:21%"></colgroup>
<thead><tr><th>ر.ت</th><th>الرمز</th><th>النسب</th><th>الاسم</th><th>تاريخ الازدياد</th><th>التوقيع</th></tr></thead><tbody>${rows}</tbody></table>
</main>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title} - ${code}</title><style>
${paperFontFaces(assetOrigin)}
${LETTERHEAD_CSS}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{color-scheme:light}body{margin:0;background:#fff}
.exam-paper{padding:10mm 9mm;color:#111;font:11pt/1.35 var(--paper-font,serif);-webkit-box-decoration-break:clone;box-decoration-break:clone}
.exam-paper+.exam-paper{break-before:page}
.exam-paper .lh-title h2{font-size:15pt}
.facts{display:grid;grid-template-columns:3fr 2fr;gap:1mm 8mm;margin:3.5mm 0}
.facts div{display:flex;gap:2mm;min-width:0}.facts dt{font-weight:700;white-space:nowrap}.facts dd{margin:0;min-width:0}
.blank{display:inline-block;width:32mm;border-bottom:.9pt dotted #374151}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{border:.75pt solid #1f2937;padding:0 1.8mm;text-align:center;vertical-align:middle;line-height:1.2;overflow-wrap:anywhere}
th{height:9mm;background:#f3f4f6;font-weight:700}td{height:${candidateRowHeight(candidates.length, !!options.teachers)}mm;font-size:10.5pt}
td.number{font-weight:700}td.name{text-align:start}
thead{display:table-header-group}tr{break-inside:avoid}
@page{size:A4 portrait;margin:0}
</style></head><body>${(options.teachers ?? [null]).map(sheet).join('')}</body></html>`;
}
