import { foldSubjectName, SCHOOL_CLASS_ARABIC_NAMES, SCHOOL_CLASS_NAMES, toAppClassName } from '@sms/contracts';
import type { TeachingAssignment } from '@/features/Homework/config/homeworkTeaching';

/**
 * What a paper says at its top: its class, its subject and what it is marked
 * out of. Read from its words alone (paperHeadingText), on this page, without
 * the AI. Only what is printed is read: a heading that names two classes or two
 * subjects names none, and the teacher is asked.
 */

type Named = { id: string; name: string };
export type HeadingSubject = Named & { nameAr?: string | null; subSubjects?: ReadonlyArray<{ name: string }> | null };
/** Subjects a heading's word may mean: `direct` as named, `related` where the class is not taught that one. */
type SubjectMention = { direct: string[]; related: string[] };
export type PaperHeading = {
  /** The levels it may be of, by app name: « المستوى الثالث » is CE2 or 3AC. */
  levels: string[];
  subjects: SubjectMention[];
  marks: number | null;
};

/** The heading's length: past it, and from the first exercise, the words are the paper's own. */
const LINES = 10;
const CHARACTERS = 900;
const BIDI = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu;
const EXERCISE = /(?<!\p{L})(?:exercices?|activite|question|تمرين|التمرين)\s*(?:n\s*°?\s*)?\d/u;
const NUMBERED = /^[\s\-–•]*(?:\d{1,2}|[ivx]{1,4})\s*[-–).]\s*(?!\d)/u;

/** One spelling of the words: no accents or vowel signs, one form of each Arabic letter, Latin digits. */
const fold = (text: string) => foldSubjectName(text.replace(BIDI, '')).replace(/ى/gu, 'ي').replace(/ـ/gu, '')
  .replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x660));
/** A PDF keeps « لا » as one sign, often read back as « ال »: both are written the same here, in what is read and in what is looked for. */
const sameLamAlef = (text: string) => text.replace(/[ال]{2,}/gu, (run) => [...run].sort().join(''));
/** The words alone, single-spaced; a digit stuck to an Arabic word is let go of it (« رقم 2مادة »). */
const words = (text: string) => sameLamAlef(fold(text)).replace(/[^\p{L}\d]+/gu, ' ')
  .replace(/(\p{Script=Arabic})(\d)/gu, '$1 $2').replace(/(\d)(\p{Script=Arabic})/gu, '$1 $2').trim();
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const whole = (pattern: string) => new RegExp(`(?<![\\p{L}\\d])(?:${pattern})(?![\\p{L}\\d])`, 'gu');
/** An Arabic word with or without its article. */
const arabicWord = (word: string) => `(?:${words(word)}|${words(`ال${word}`)})`;

/** The lines above the first exercise. */
export function headingOf(text: string): string {
  const kept: string[] = [];
  for (const line of text.split('\n')) {
    const folded = fold(line);
    if (!folded) continue;
    if (kept.length && NUMBERED.test(folded)) break;
    const exercise = folded.search(EXERCISE);
    kept.push(exercise < 0 ? folded : folded.slice(0, exercise));
    if (exercise >= 0 || kept.length >= LINES) break;
  }
  return kept.join('\n').slice(0, CHARACTERS);
}

const PRIMARY = ['CP', 'CE1', 'CE2', 'CM1', 'CM2', 'CE6'];
const COLLEGE = ['1AC', '2AC', '3AC'];
const BAC = ['1BAC', '2BAC'];
const PRESCHOOL = ['MS', 'GS'];
const FRENCH_ORDINALS = ['premiere', 'deuxieme', 'troisieme', 'quatrieme', 'cinquieme', 'sixieme'];
const ARABIC_ORDINALS = [['أول', 'أولى'], ['ثاني', 'ثانية'], ['ثالث', 'ثالثة'], ['رابع', 'رابعة'], ['خامس', 'خامسة'], ['سادس', 'سادسة']];

const NTH = '([1-6]) ?(?:ere|er|re|eme|e|nde|nd)?|(' + FRENCH_ORDINALS.join('|') + ')';
const IN_PRIMARY = 'primaire|aep|apg|ap';
const IN_COLLEGE = 'college|collegiale?|secondaire collegiale?|apic|asc|ac';
const FRENCH_CYCLE = whole(`(?:${NTH}) ?(?:annee )?(?:scolaire )?(?:de l |du |de |en |l )?(?:enseignement )?(?:(${IN_PRIMARY})|(${IN_COLLEGE}))`);
/** « Niveau : 6ème », « classe de 3e », « 4ème année » (but not « Contrôle 2, année scolaire »). */
const FRENCH_LEVEL = whole(`(?:niveau|classe)s?(?: de)? (?:${NTH})(?: annee)?|(?:([1-6]) ?(?:ere|er|re|eme|e|nde|nd)|(${FRENCH_ORDINALS.join('|')})) annee`);
/** « Évaluation de SVT - 6ème »: an ordinal alone, unless it counts something else (« 3ème trimestre »). */
const FRENCH_ALONE = /(?<![\p{L}\d])([3-6]) ?(?:eme|e)(?![\p{L}\d])(?! (?:semestre|trimestre|periode|controle|evaluation|devoir|partie|etape|session|sequence|semaine|bilan|arret|palier|test|exercice|unite(?! \d)))/gu;

const oneOf = (some: readonly string[]) => some.map(arabicWord).join('|');
const ARABIC_NTH = `(?:${ARABIC_ORDINALS.map((forms) => `(${oneOf(forms)})`).join('|')})`;
const ARABIC_CYCLES = [['ابتدائي', 'ابتدائية'], ['إعدادي', 'إعدادية'], ['بكالوريا', 'باكالوريا'], ['أولي'], ['روض']];
const ARABIC_CYCLE = `(?:من )?(?:(?:${oneOf(['سلك', 'تعليم', 'ثانوي'])}) )*(?:${ARABIC_CYCLES.map((forms) => `(${oneOf(forms)})`).join('|')})`;
const ARABIC_LEVEL = whole(`(?:${oneOf(['مستوى', 'سنة', 'قسم'])}) (?:${ARABIC_NTH}|([1-6]))(?: ${ARABIC_CYCLE})?`);
const ARABIC_NAMED = whole(`${ARABIC_NTH} ${ARABIC_CYCLE}`);

const ordinalOf = (digit?: string, word?: string) => (digit ? Number(digit) : word ? FRENCH_ORDINALS.indexOf(word) + 1 : 0);
const nth = (cycle: readonly string[], ordinal: number) => cycle.slice(ordinal - 1, ordinal);
/** A level without its cycle: the primary year, or the collège one of the same number. */
const either = (ordinal: number) => [...nth(PRIMARY, ordinal), ...nth(COLLEGE, ordinal)];

function levelsOf(text: string, classNames: readonly string[]): string[] {
  // « CE6 » or « السادس ابتدائي » says the level; « Niveau 2 » or « 3ème » may.
  const said: string[][] = [], hinted: string[][] = [];
  // A name is taken out once read, so « السنة الثالثة إعدادي » is not also a bare « الثالثة ».
  let left = text;
  const take = (pattern: RegExp, read: (match: string[]) => string[]) => {
    left = left.replace(pattern, (...match) => {
      const levels = read(match as string[]);
      if (levels.length) (levels.length > 1 ? hinted : said).push(levels);
      return levels.length ? ' | ' : match[0];
    });
  };

  const known = new Map<string, string>();
  for (const { app, official } of SCHOOL_CLASS_NAMES) { known.set(app, app); known.set(official, app); }
  for (const name of ['PS', 'MS', 'GS', 'TC', '1BAC', '2BAC']) known.set(name, name);
  for (const name of classNames) known.set(name.trim(), toAppClassName(name).toUpperCase());
  for (const [name, level] of [...known].sort(([one], [other]) => other.length - one.length)) {
    const folded = words(name);
    // A class called « A » or « 1 » is no word to look for.
    if (folded.length < 2 || /^\d+$/u.test(folded)) continue;
    // « CE 2 » is CE2, « 3 AC » is 3AC.
    take(whole(escaped(folded).replace(/(\p{L})(?=\d)|(\d)(?=\p{L})/gu, '$& ?')), () => [level]);
  }
  for (const [level, name] of Object.entries(SCHOOL_CLASS_ARABIC_NAMES)) take(whole(words(name)), () => [level]);
  for (const [name, level] of [['petite section', 'PS'], ['moyenne section', 'MS'], ['grande section', 'GS'], ['tronc commun', 'TC']] as const) take(whole(name), () => [level]);

  take(FRENCH_CYCLE, ([, digit, word, primary, college]) => (primary || college ? nth(primary ? PRIMARY : COLLEGE, ordinalOf(digit, word)) : []));
  const arabic = (groups: string[], digit: string | undefined, cycles: string[]) => {
    const ordinal = digit ? Number(digit) : groups.findIndex(Boolean) + 1;
    const cycle = [PRIMARY, COLLEGE, BAC, PRESCHOOL, ['PS']][cycles.findIndex(Boolean)];
    return cycle ? nth(cycle, ordinal) : either(ordinal);
  };
  take(ARABIC_LEVEL, (match) => arabic(match.slice(1, 7), match[7], match.slice(8, 13)));
  take(ARABIC_NAMED, (match) => arabic(match.slice(1, 7), undefined, match.slice(7, 12)));
  take(FRENCH_LEVEL, ([, digit, word, otherDigit, otherWord]) => either(ordinalOf(digit ?? otherDigit, word ?? otherWord)));
  take(FRENCH_ALONE, ([, digit]) => either(Number(digit)));

  // Two levels that exclude each other are none.
  const mentions = said.length ? said : hinted;
  return mentions.length ? mentions.reduce((some, next) => some.filter((level) => next.includes(level))) : [];
}

/** What teachers write for a subject, whatever name the school gave it. */
const SUBJECT_WORDS = {
  maths: ['mathématiques', 'mathématique', 'maths', 'math', 'الرياضيات', 'رياضيات'],
  science: ['activité scientifique', 'activités scientifiques', 'éveil scientifique', 'النشاط العلمي', 'نشاط علمي'],
  svt: ['sciences de la vie et de la terre', 'svt', 's.v.t', 'علوم الحياة والأرض'],
  physics: ['physique-chimie', 'sciences physiques', 'الفيزياء والكيمياء', 'العلوم الفيزيائية'],
  arabic: ['العربية', 'اللغة العربية', 'arabe', 'langue arabe'],
  french: ['français', 'langue française', 'اللغة الفرنسية', 'الفرنسية'],
  english: ['anglais', 'english', 'langue anglaise', 'اللغة الإنجليزية', 'الإنجليزية'],
  islamic: ['éducation islamique', 'التربية الإسلامية', 'تربية إسلامية'],
  history: ['histoire-géographie', 'histoire-géo', 'histoire et géographie', 'الاجتماعيات', 'اجتماعيات'],
  art: ['éducation artistique', 'arts plastiques', 'التربية الفنية', 'التربية التشكيلية'],
  sport: ['éducation physique et sportive', 'éducation physique', 'eps', 'التربية البدنية'],
  computing: ['informatique', 'المعلوميات', 'الإعلاميات'],
} as const;
/** The same lessons under the name of another cycle: a CM2 paper of « SVT » is Activité scientifique. */
const RELATED: Partial<Record<keyof typeof SUBJECT_WORDS, keyof typeof SUBJECT_WORDS>> = { science: 'svt', svt: 'science' };

function subjectsOf(text: string, subjects: readonly HeadingSubject[]): SubjectMention[] {
  const wholes = new Map<string, SubjectMention>();
  const parts = new Map<string, SubjectMention>();
  const enter = (list: Map<string, SubjectMention>, name: string, direct: string[], related: string[] = []) => {
    const folded = words(name);
    if (folded.length < 2 || !(direct.length || related.length)) return;
    const known = list.get(folded) ?? { direct: [], related: [] };
    list.set(folded, { direct: [...new Set([...known.direct, ...direct])], related: [...new Set([...known.related, ...related])] });
  };
  const own = (subject: HeadingSubject) => [subject.name, subject.nameAr].filter((name): name is string => Boolean(name));
  const called = (key: keyof typeof SUBJECT_WORDS) => {
    const names = new Set(SUBJECT_WORDS[key].map(words));
    return subjects.filter((subject) => own(subject).some((name) => names.has(words(name)))).map(({ id }) => id);
  };
  for (const key of Object.keys(SUBJECT_WORDS) as (keyof typeof SUBJECT_WORDS)[]) {
    const direct = called(key), other = RELATED[key], related = other ? called(other) : [];
    for (const name of SUBJECT_WORDS[key]) enter(wholes, name, direct, related);
  }
  for (const subject of subjects) {
    for (const name of own(subject)) enter(wholes, name, [subject.id]);
    for (const part of subject.subSubjects ?? []) enter(parts, part.name, [subject.id]);
  }

  let left = text;
  // The longest names first: « Physique » is not read inside « Éducation physique et sportive ».
  const read = (list: Map<string, SubjectMention>) => {
    const found = new Map<string, SubjectMention>();
    for (const [name, mention] of [...list].sort(([one], [other]) => other.length - one.length)) {
      left = left.replace(whole(`و?${escaped(name)}`), () => {
        found.set([...mention.direct, '/', ...mention.related].join(), mention);
        return ' | ';
      });
    }
    return [...found.values()];
  };
  const named = read(wholes);
  // « Grammaire » alone still says Français; beside a subject's name it adds nothing.
  return named.length ? named : read(parts);
}

const TOTALS = [5, 10, 15, 20, 30, 40, 50, 60, 80, 100];
/** « /20 » once; never a year (« 2026/2027 »), a day (« …/…/20… ») or a pupil's mark (« 15/20 »). */
function marksOf(heading: string): number | null {
  const read = [
    ...heading.matchAll(/(?<![\d/]\s*)\/\s*(\d{1,3})(?!\s*[\d/.,…_])/gu),
    ...heading.matchAll(/(?:note|نقطه)[\s:._…-]{0,60}(\d{1,3})\s*\/(?!\s*\d)/gu),
  ].map(([, total]) => Number(total)).filter((total) => TOTALS.includes(total));
  return new Set(read).size === 1 ? read[0] : null;
}

export function readHeading(text: string, { classes, subjects }: { classes: readonly Named[]; subjects: readonly HeadingSubject[] }): PaperHeading {
  const heading = headingOf(text), plain = words(heading);
  return { levels: levelsOf(plain, classes.map(({ name }) => name)), subjects: subjectsOf(plain, subjects), marks: marksOf(heading) };
}

/** Whether the heading says anything of the class or the subject. */
export const saysPlace = (heading: PaperHeading | null): heading is PaperHeading => Boolean(heading && (heading.levels.length || heading.subjects.length));

/** What the paper says it is, as the teacher reads it: « CE2 / 3AC · Mathématiques ». */
export const headingLabel = (heading: PaperHeading, subjects: readonly Named[]) => [
  heading.levels.join(' / '),
  heading.subjects.map(({ direct, related }) => subjects.find(({ id }) => id === (direct[0] ?? related[0]))?.name).filter(Boolean).join(' / '),
].filter(Boolean).join(' · ');

/** Whether a heading's words hold this name, whole. */
export const headingNames = (text: string, name: string) => {
  const folded = words(name);
  return folded.length > 1 && whole(escaped(folded)).test(words(headingOf(text)));
};

export type PaperPlace = {
  classId?: string;
  subjectId?: string;
  /** What the class and the subject may still be, for the teacher to choose from. */
  classIds: string[];
  subjectIds: string[];
  /** The levels the paper names, when they are not the open folder's, or not taught here. */
  otherLevels: string[];
};

export type ImportTeacher = { id: string; name?: string | null; assignments?: TeachingAssignment[] | null };

/** Who teaches this subject in this class, and in which sections: an assessment is for all of one teacher's. */
export const teachersOf = (teachers: readonly ImportTeacher[], classId: string, subjectId: string) => teachers.flatMap(({ id, name, assignments }) => {
  const sectionIds = unique((assignments ?? []).filter((item) => item.classId === classId && item.subjectIds?.includes(subjectId)).flatMap((item) => item.sectionIds ?? []));
  return sectionIds.length ? [{ id, name: name ?? id, sectionIds }] : [];
});

const unique = (ids: string[]) => [...new Set(ids)];
const only = (ids: string[]) => (ids.length === 1 ? ids[0] : undefined);

/**
 * The class and the subject the heading means, among those taught: the
 * teacher's own, or everyone's for whoever files for others. `folder` is the
 * class of the open folder; it settles what the paper leaves open, and is
 * never replaced without the teacher being told.
 */
export function placeOf(heading: PaperHeading, { classes, teaching, folder, subjectId: chosen }: {
  classes: readonly Named[]; teaching: readonly TeachingAssignment[]; folder?: string; subjectId?: string;
}): PaperPlace {
  const levelOf = (id: string) => toAppClassName(classes.find((item) => item.id === id)?.name ?? '').toUpperCase();
  const taughtIn = (classId?: string) => unique(teaching.filter((item) => !classId || item.classId === classId).flatMap((item) => item.subjectIds ?? []));
  const meant = (classId?: string) => {
    const taught = new Set(taughtIn(classId));
    return unique(heading.subjects.flatMap(({ direct, related }) => {
      const here = direct.filter((id) => taught.has(id));
      return here.length ? here : related.filter((id) => taught.has(id));
    }));
  };
  const taughtClasses = unique(teaching.map((item) => item.classId)).filter((id) => classes.some((item) => item.id === id));

  const named = taughtClasses.filter((id) => heading.levels.includes(levelOf(id)));
  let classIds = heading.levels.length ? named : taughtClasses;
  if (classIds.length > 1 && heading.subjects.length) {
    const withSubject = classIds.filter((id) => meant(id).length);
    if (withSubject.length) classIds = withSubject;
  }
  const classId = folder ?? only(classIds);
  const otherLevels = !heading.levels.length || (folder ? heading.levels.includes(levelOf(folder)) : named.length) ? [] : heading.levels;

  const subjects = meant(classId), taught = taughtIn(classId);
  return {
    classId,
    classIds: classIds.length ? classIds : taughtClasses,
    // A subject the paper names and nobody teaches there is asked, even where only one other is taught.
    subjectId: chosen && taught.includes(chosen) ? chosen : only(subjects.length || heading.subjects.length ? subjects : taught),
    subjectIds: subjects.length ? subjects : taught,
    otherLevels,
  };
}
