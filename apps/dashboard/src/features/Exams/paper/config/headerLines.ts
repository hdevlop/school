import { correctionLabel } from './correctionSheet';

/**
 * What a line at the top of a Word file is. Only a line made of a header's
 * own things through and through (« Nom : …… Classe : CE6 », « École Al
 * Amal ») may leave the pupils' copy unasked: « Souligne le nom : le chat
 * dort. » names a noun, and is the exam's.
 */

/** Where a line goes on to something else: a bar, a tab, dots to write on, wide room. */
const ROOM = String.raw`[|│\t]|[.…_]{2,}|…|\s{2,}|\s[–—-]\s`;
const ROOM_HERE = new RegExp(`(?:${ROOM})`, 'uy');
const END = String.raw`(?!\p{L})`;
/** What the pupil fills: only room to write follows. */
const PUPIL = new RegExp(String.raw`(?:(?:noms?|pr[ée]noms?)(?:\s*(?:et|&|/)\s*(?:noms?|pr[ée]noms?))?(?:\s+(?:de l['’][ée]l[èe]ve|du candidat|complet))?|n\s*[°º]\s*(?:d['’]\s*(?:examen|ordre)|de table)|num[ée]ro(?:\s+d['’]\s*(?:examen|ordre))?|code massar|[ée]l[èe]ve|ال[اإ]سم(?:\s+(?:الكامل|الشخصي|العائلي))?(?:\s*و\s*(?:النسب|اللقب))?|اسم التلميذ(?:ة|\s*\(ة\))?(?:\s*و\s*نسبه(?:ا)?)?|النسب|رقم الامتحان|الرقم الترتيبي|رقم مسار)${END}`, 'iuy');
/** What the exam is: a short word or a number follows. */
const ABOUT = new RegExp(String.raw`(?:nom de (?:l['’](?:[ée]cole|[ée]tablissement|enseignante?)|(?:la |du )?(?:ma[iî]tresse|ma[iî]tre|professeur))|classe|niveau|ann[ée]e(?: scolaire)?|mati[eè]re|discipline|date|dur[ée]e|notes?|semestre|trimestre|session|coefficient|coeff?\.?|groupe|section|professeur|prof\.?|enseignante?|unit[ée]|p[ée]riode|bar[eè]me|total|signature|appr[ée]ciation|observations?|cycle|القسم|المستوى|السنة(?: الدراسية)?|الموسم الدراسي|(?:ال|في )?مادة|التاريخ|المدة|مدة الإنجاز|النقطة|الأسدس|الدورة|المعامل|الأستاذة?|الفوج|الوحدة|التوقيع|ملاحظات?)${END}`, 'iuy');
const INSTITUTION = new RegExp(String.raw`(?:royaume|minist[eè]re|acad[ée]mie|direction|d[ée]l[ée]gation|[ée]cole|groupe scolaire|[ée]tablissement|coll[eè]ge|lyc[ée]e|institution|(?:ال)?مملكة|(?:ال)?وزارة|(?:ال)?أكاديمية|(?:ال)?مديرية|(?:ال)?نيابة|(?:ال)?مدرسة|(?:ال)?مؤسسة|(?:ال)?مجموعة(?: ال)?\s*مدارس|(?:ال)?ثانوية|(?:ال)?إعدادية)${END}`, 'iuy');
const TITLE = new RegExp(String.raw`(?:contr[ôo]le|[ée]valuation|examen|[ée]preuve|devoir|test|interrogation|composition|(?:ال)?امتحان|(?:ال)?فرض|(?:ال)?مراقبة|(?:ال)?تقويم|(?:ال)?اختبار|math[ée]matiques|maths?|fran[çc]ais|arabe|anglais|[ée]veil(?: scientifique)?|sciences?|svt|physique|chimie|histoire|g[ée]ographie|informatique|technologie|[ée]ducation|(?:ال)?رياضيات|(?:ال)?لغة|(?:ال)?نشاط العلمي|(?:ال)?تربية|(?:ال)?علوم|(?:ال)?اجتماعيات)${END}`, 'iuy');
const YEARS = /\d{4}\s*[-–/]\s*\d{4}/uy;

const DETERMINER = String.raw`(?:les?|la|l['’]|ces?(?!\s*\d)|cette|cet|chaque|chacun|une?|des|tous|toutes|ton|ta|tes|dans|chez|selon|par)`;
/** What a teacher asks for, in the words exams are written in. */
const VERBS = new RegExp([
  String.raw`(?<!\p{L})(?:recopi|soulign|entour|encadr|rel[iî]|calcul|colori|coch|barr|trouv|cherch|observ|conjugu|transform|ordonn|compar|expliqu|justifi|cit|donn|indiqu|remplac|dessin|utilis|corrig|compt|associ|num[ée]rot|r[ée]cit|racont|nomm|d[ée]coup|rep[éè]r|s[ée]par|compl[éè]t|analys|rang|trac|montr|ajout|[ée]num[ée]r|class[ie]fi|v[ée]rifi|mesur|prononc|[ée]cout|regard|r[ée]dig|recherch|pos|plac)(?:e|es|ez|er|ons)(?!\p{L})(?!\s+et\s+(?:pr[ée])?nom)`,
  String.raw`(?<!\p{L})(?:[ée]cris|[ée]cri(?:re|vez)|lis(?:ez)?|lire|r[ée]pond(?:s|ez|re)|choisi(?:s|ssez|r)|mets|mett(?:ez|re)|construi(?:s|sez|re)|r[ée]sou(?:s|dre)|r[ée]solvez|d[ée]cri(?:s|re|vez)|d[ée]fini(?:s|ssez|r)|rempli(?:s|ssez|r)|dis|dites|fais|faites|consignes?)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:class|not)e[rz]?\s*:?\s+${DETERMINER}(?!\p{L})`,
  String.raw`^\P{L}*(?!(?:chez|assez|rez)(?!\p{L}))\p{L}{3,}ez(?!\p{L})`,
  // With their vowels taken off, and أ إ آ written ا.
  String.raw`(?<!\p{L})(?:ثم |و|ف)?(?:استخرج|اكمل|املا|ضع|اكتب|رتب|حدد|اجب|اقرا|اربط|احسب|صنف|اصنف|اذكر|انقل|اختر|اشطب|سطر|ركب|اشرح|علل|صحح|قارن|لاحظ|انجز|اعرب|ابحث|هات|ارسم|انسخ|وظف|استعمل|اتمم|احط|احيط|اصل|لون|استبدل|عوض|ميز|استنتج|فسر|عرف|تعليمات?)(?:ي|وا)?(?!\p{L})`,
  String.raw`^\P{L}*(?:صل|عين|حول|بين)\s+(?:ال|كل|ب|بين)`,
].join('|'), 'iu');
const plainArabic = (text: string) => text.normalize('NFC').replace(/[\u064B-\u0652\u0640]/gu, '').replace(/[أإآٱ]/gu, 'ا');

/** From `at`, past the room to write in and the signs between two fields. */
function pastRoom(line: string, at: number) {
  const found = /^(?:\s|[|│:;,.…_/()–—-])*/u.exec(line.slice(at))![0];
  return at + found.length;
}
const match = (pattern: RegExp, line: string, at: number) => { pattern.lastIndex = at; return pattern.exec(line)?.[0].length ?? 0; };
const OPENS_ON = new RegExp(String.raw`^${DETERMINER}(?!\p{L})`, 'iu');
const PARTED = new RegExp(`${ROOM}|[:;,/]`, 'u');
/** How long what follows a field's name may be, and what stands by itself. */
const VALUE = { about: 40, named: 90 };
const fieldAt = (line: string, at: number) => match(ABOUT, line, at) || match(PUPIL, line, at);

/** Whether a line is made of a header's things alone, one after the other. */
function isFields(line: string): boolean {
  let at = pastRoom(line, 0);
  if (at === line.length) return false;
  while (at < line.length) {
    // « Nom de l'école » is no pupil's: it is looked for first.
    const about = match(ABOUT, line, at), pupil = about ? 0 : match(PUPIL, line, at);
    if (pupil) {
      const next = pastRoom(line, at + pupil);
      if (next < line.length && !fieldAt(line, next) && !/^\d+\s*$/u.test(line.slice(next))) return false;
      at = next;
      continue;
    }
    const named = about ? 0 : match(INSTITUTION, line, at) || match(TITLE, line, at) || match(YEARS, line, at);
    const number = about || named ? 0 : /^\d+(?![\p{L}\d])/u.exec(line.slice(at))?.[0].length ?? 0;
    // « École, maison, jardin » is a list of words.
    if ((!about && !named && !number) || (named && /^\s*[,;]/u.test(line.slice(at + named)))) return false;
    const from = at + (about || named || number);
    const colon = /^\s*:?\s*/u.exec(line.slice(from))![0].length;
    let end = from + colon;
    while (end < line.length && !match(ROOM_HERE, line, end) && !(/[\s|,/(]/u.test(line[end - 1]) && fieldAt(line, end))) end++;
    const value = line.slice(from + colon, end).trim();
    if (value.length > (about ? VALUE.about : VALUE.named)) return false;
    if (about && !/^date/iu.test(line.slice(at)) && OPENS_ON.test(value)) return false;
    at = pastRoom(line, end);
  }
  return true;
}

/** « le nom », « الاسم » where a sentence speaks of it, rather than where a field opens. */
function speaksOfName(line: string) {
  for (const { index } of line.matchAll(/(?<!\p{L})(?:(?:pr[ée])?noms?|ال[اإ]سم|النسب)(?!\p{L})/giu)) {
    const before = line.slice(0, index).split(PARTED).at(-1)!.replace(/^\P{L}+/u, '').trim();
    if (before && !/^(?:votre|ton|mon|(?:pr[ée])?noms?\s*(?:et|&)|(?:ال[اإ]سم\s*)?و)$/iu.test(before) && !isFields(before)) return true;
  }
  return false;
}

/**
 * Whether a line says something to the pupils, rather than names a thing: an
 * instruction, a question, a whole sentence, a numbered question. In doubt it
 * is one, and stays on their copy.
 */
export function asksPupils(words: string): boolean {
  return words.split(/[\n\u2028]/u).some((each) => {
    const line = each.replace(/\u00a0/gu, ' ').trim();
    if (!/\p{L}/u.test(line) || correctionLabel(line)) return false;
    return /[?؟!]/u.test(line) || VERBS.test(plainArabic(line)) || /^\d+\s*[).-]\s*\p{L}/u.test(line)
      || (/\p{L}\s*\.$/u.test(line) && (line.match(/\p{L}+/gu)?.length ?? 0) >= 4) || speaksOfName(line);
  });
}

/** Whether a line is a header's through and through: its fields, the school, the exam's name. */
export const isHeaderLine = (words: string) => {
  const line = words.replace(/\u00a0/gu, ' ').trim();
  return correctionLabel(line) !== null || (isFields(line) && !asksPupils(line));
};
/** Whether it opens with the school or who it answers to: « École Al Amal », « مدرسة الأمل ». */
export const isInstitutionLine = (words: string) => match(INSTITUTION, words.trim(), 0) > 0 && isHeaderLine(words);

/** The words of a lesson, in a table that is no header though it has « Nom » over a column. */
const LESSON = /(?<!\p{L})(?:verbes?|adjectifs?|d[ée]terminants?|pronoms?|adverbes?|articles?|phrases?|sujet|compl[ée]ments?|singulier|pluriel|masculin|f[ée]minin|(?:ال)?فعل|(?:ال)?فاعل|(?:ال)?حرف|(?:ال)?جملة|(?:ال)?صفة|(?:ال)?مفرد|(?:ال)?جمع|(?:ال)?مذكر|(?:ال)?مؤنث)(?!\p{L})/iu;
/** In a header's table, a short line that says nothing else may be its title: it stands with the fields around it. */
const TITLE_LENGTH = 90;
export const mayBeTitle = (words: string) => words.trim().length <= TITLE_LENGTH && !asksPupils(words) && !LESSON.test(words)
  && !/(?<!\p{L})(?:(?:pr[ée])?noms?|ال[اإ]سم|النسب)(?!\p{L})/iu.test(words);
