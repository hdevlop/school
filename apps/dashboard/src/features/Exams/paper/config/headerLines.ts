import { correctionLabel } from './correctionSheet';

/**
 * What a line at the top of a Word file is. Only a line made of a header's
 * own things through and through (« Nom : …… Classe : CE6 », « École Al
 * Amal ») may leave the pupils' copy unasked: « Souligne le nom : le chat
 * dort. » names a noun, and is the exam's.
 */

/** « Note », « …… » and « 20 » one over the other, as a mark is often drawn, on one line: « …… / 20 ». Each character keeps its place. */
export const unstacked = (words: string) => words.replace(/(?<=(?<!\p{L})(?:notes?|(?:ال)?نقطة)[^\p{L}\d٠-٩۰-۹/]*[.…_—–-]{2,}\s*)\n(?=\s*(?:10|20|30|40|50|60|100|[١٢٣٤٥٦۱۲۳۴۵۶][٠۰]|[١۱][٠۰]{2})\s*(?:\n|$))/giu, '/');

const DIGITS = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
/**
 * A line with its figures as they are read here, each character in its place:
 * « ٢٠ » is 20, « Note sur 20 » is « Note / 20 », and what only says which way
 * the words run says nothing.
 */
export const usualFigures = (words: string) => unstacked(words).replace(/[\u00a0\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/[٠-٩۰-۹]/gu, (digit) => String(DIGITS.indexOf(digit) % 10)).replace(/[\u2044\u2215\uFF0F]/gu, '/')
  .replace(/(?<=(?<!\p{L})(?:notes?|(?:ال)?نقطة)[^\p{L}\d/]*)(?:sur|على|من)(?=\s*(?:10|20|30|40|50|60|100)(?!\s*[\p{L}\d]))/giu, (word) => '/'.padEnd(word.length));

/** Where a line goes on to something else: a bar, a tab, dots to write on, wide room. */
const ROOM = String.raw`[|│\t]|[.…_]{2,}|…|\s{2,}|\s[–—-]\s`;
const ROOM_HERE = new RegExp(`(?:${ROOM})`, 'uy');
/** The same in a name, which a dash goes on with: « Évaluation de SVT – CM1 ». */
const NAME_ENDS = new RegExp(String.raw`(?:[|│\t]|[.…_]{2,}|…|\s{2,})`, 'uy');
const END = String.raw`(?!\p{L})`;
/** What the pupil fills: only room to write follows. */
const PUPIL = new RegExp(String.raw`(?:(?:noms?|pr[ée]noms?)(?:\s*(?:et|&|/)\s*(?:noms?|pr[ée]noms?))?(?:\s+(?:de l['’][ée]l[èe]ve|du candidat|complet))?|n\s*[°º]\s*(?:d['’]\s*(?:examen|ordre)|de table)|num[ée]ro(?:\s+d['’]\s*(?:examen|ordre))?|code massar|[ée]l[èe]ve|ال[اإ]سم(?:\s+(?:الكامل|الشخصي|العائلي))?(?:\s*و\s*(?:النسب|اللقب))?|اسم التلميذ(?:ة|\s*\(ة\))?(?:\s*و\s*نسبه(?:ا)?)?|النسب|رقم الامتحان|الرقم الترتيبي|رقم مسار|n\s*[°º](?=\s*(?:$|[:|│\t…]|[.…_]{2,})))${END}`, 'iuy');
/** What the exam is: a short word or a number follows. */
const ABOUT = new RegExp(String.raw`(?:nom de (?:l['’](?:[ée]cole|[ée]tablissement|enseignante?)|(?:la |du )?(?:ma[iî]tresse|ma[iî]tre|professeur))|classe|niveau|ann[ée]e(?: scolaire)?|mati[eè]re|discipline|date|dur[ée]e|notes?|semestre|trimestre|session|coefficient|coeff?\.?|groupe(?!\s+scolaire)|section|professeur|prof\.?|enseignante?|unit[ée](?=\s*:?\s*\d)|p[ée]riode|bar[eè]me|la note|signature|appr[ée]ciation|cycle|القسم|المستوى|السنة(?: الدراسية)?|الموسم الدراسي|(?:ال|في )?مادة|التاريخ|المدة|مدة الإنجاز|النقطة|الأسدس|الدورة|المعامل|الأستاذة?|الفوج|الوحدة|التوقيع)${END}`, 'iuy');
const INSTITUTION = new RegExp(String.raw`(?:royaume|minist[eè]re|acad[ée]mie|direction|d[ée]l[ée]gation|[ée]cole|groupe scolaire|[ée]tablissement|coll[eè]ge|lyc[ée]e|institution|(?:ال)?مملكة|(?:ال)?وزارة|(?:ال)?أكاديمية|(?:ال)?مديرية|(?:ال)?نيابة|(?:ال)?مدرسة|(?:ال)?مؤسسة|(?:ال)?مجموعة(?: ال)?\s*مدارس|(?:ال)?ثانوية|(?:ال)?إعدادية)${END}`, 'iuy');
/** The exam's own name, over its exercises. */
const EXAM = new RegExp(String.raw`(?:contr[ôo]le|[ée]valuation|examen|[ée]preuve|devoir|test|interrogation|(?:ال)?امتحان|(?:ال)?فرض|(?:ال)?مراقبة|(?:ال)?تقويم|(?:ال)?اختبار)s?${END}`, 'iuy');
const SUBJECT = new RegExp(String.raw`(?:math[ée]matiques|maths?|fran[çc]ais|arabe|anglais|[ée]veil(?: scientifique)?|sciences?|svt|physique|chimie|histoire|g[ée]ographie|informatique|technologie|[ée]ducation|(?:ال)?رياضيات|(?:ال)?لغة|(?:ال)?نشاط العلمي|(?:ال)?تربية|(?:ال)?علوم|(?:ال)?اجتماعيات)${END}`, 'iuy');
const YEARS = /\d{4}\s*[-–/]\s*\d{4}/uy;
/**
 * The words an exam's own name is made of: « Contrôle continu n° 2 de
 * mathématiques », « الامتحان الموحد المحلي ». With any other (« Test de
 * combustion ») it may be the title of an exercise.
 */
const OF_EXAMS = new RegExp(String.raw`^(?:${[
  'n|no|num[ée]ro|de|du|des|d|la|le|les|l|et|en|pour|[àa]|au|aux|sur|premi[eè]re?|deuxi[eè]me|second[e]?|troisi[eè]me|quatri[eè]me|cinqui[eè]me|sixi[eè]me|[èe]re?|[èe]me|er|nde|fin|mi|i{1,3}|iv|vi{0,3}|[a-h]',
  'continus?|[ée]crite?s?|orale?s?|finale?s?|blancs?|blanches?|locale?s?|locaux|provincial(?:e|es)?|provinciaux|r[ée]gional(?:e|es)?|r[ée]gionaux|national(?:e|es)?|nationaux|normalis[ée]e?s?|unifi[ée]e?s?|communs?|surveill[ée]s?|diagnostiques?|formatives?|sommatives?|certificati(?:f|ve)s?|p[ée]riodiques?|mensuel(?:le)?s?|hebdomadaires?|trimestriel(?:le)?s?|semestriel(?:le)?s?|annuel(?:le)?s?|libres?|maison|classe|rattrapage|soutien|rem[ée]diation|consolidation|r[ée]vision|synth[eè]se|bilan|entr[ée]e|sortie|passage|certificat|[ée]tudes|brevet|baccalaur[ée]at',
  'niveau|cycle|trimestre|semestre|session|p[ée]riode|unit[ée]s?|module|s[ée]quence|s[ée]ance|le[çc]on|semaine|ann[ée]e|scolaires?|primaires?|secondaires?|coll[eè]ges?|coll[ée]gial(?:e|es)?|lyc[ée]e|[ée]cole|[ée]tablissement|cp|ce|cm|ac|aep|ap|bac|tc|dur[ée]e|min|h|janvier|f[ée]vrier|mars|avril|mai|juin|septembre|octobre|novembre|d[ée]cembre',
  'math[ée]matiques|maths?|fran[çc]ais|arabe|anglais|amazighe?|espagnol|[ée]veil|scientifiques?|sciences?|svt|physique|chimie|histoire|g[ée]ographie|informatique|technologie|[ée]ducation|islamique|civique|artistique|citoyennet[ée]|vie|terre|naturelles?|sociales?|mati[eè]re|discipline',
  'lecture|[ée]criture|grammaire|conjugaison|orthographe|vocabulaire|lexique|dict[ée]e|compr[ée]hension|production|expression|r[ée]daction|po[ée]sie|r[ée]citation|langues?|langage|communication|calcul|mental|num[ée]ration|nombres?|op[ée]rations|g[ée]om[ée]trie|mesures?|grandeurs|probl[eè]mes|alg[eè]bre|activit[ée]s?|acquis|comp[ée]tences|connaissances|apprentissages',
  '(?:و|ب|ل|في|على|من|رقم|صعيد|الخاص|الخاصة)|(?:ال|لل|وال|بال|[لبو])?(?:موحدة?|محلية?|[إا]قليمية?|جهوية?|وطنية?|مستمرة?|محروسة?|كتابية?|شفوية?|شفهية?|منزلية?|تشخيصية?|تكوينية?|[إا]جمالية?|نهائية?|تجريبية?|داعمة|دعم|مؤسسة|مدرسة|[أا]ول|[أا]ولى|ثانية?|ثالثة?|رابعة?|خامسة?|سادسة?|دورة|[أا]سدس|[أا]سدوس|مرحلة|وحدة|فترة|سنة|دراسية?|مستوى|قسم|سلك|تعليم|ابتدائية?|[إا]عدادية?|[إا]شهادية?|شهادة|دروس|نيل|مدة|دقيقة)',
  '(?:ال|لل|وال|بال|[لبو])?(?:مادة|رياضيات|لغة|عربية|فرنسية|[إا]نجليزية|[أا]مازيغية|نشاط|[أا]نشطة|علمي|علمية|علوم|حياة|[أا]رض|فيزياء|كيمياء|تربية|[إا]سلامية|تشكيلية|فنية|مدنية|اجتماعيات|تاريخ|جغرافيا|قراءة|مقروء|فهم|[إا]ملاء|تعبير|[إا]نشاء|خط|صرف|تحويل|نحو|تراكيب|معجم|شكل|كتابة|تطبيقات|حساب|هندسة|قياس|قرآن|كريم|حديث|محفوظات|استماع|تحدث|مكون)',
].join('|')})$`, 'iu');
const namesExam = (words: string) => (words.replace(/[\u064B-\u0652\u0640]/gu, '').match(/\p{L}+/gu) ?? []).every((word) => OF_EXAMS.test(word));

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
/** Words of a lesson as much as fields: only with their colon, a number or room after them. « Matière vivante », « Cycle de l'eau » are neither. */
const PLAIN_WORD = /^(?:mati[eè]re|discipline|notes?|section|p[ée]riode|cycle|groupe|المادة|النقطة|المدة|الوحدة|الفوج)$/iu;
const SET_OFF = /^(?:\s*(?:$|[:|│\t/\d]|[.…_])|\s{2,})/u;
/** A lesson's own words in place of a class or a group: « Classe grammaticale », « Niveau de langue ». */
const OF_LESSON = /^(?:grammatica|nomina|verba|du nom|de langue)/iu;
/** « Karim Alaoui » written beforehand, unlike « chat, table ». */
const PERSON = /^\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,3}(?=\s*(?:$|[|│\t.…_]|\s{2,}))/u;
/** How long what follows a field's name may be, and what stands by itself. */
const VALUE = { about: 40, named: 90 };
const fieldAt = (line: string, at: number) => match(ABOUT, line, at) || match(PUPIL, line, at);

/** A date, and a year: with what the marks are out of (« …… / 20 »), the only figures alone in a header. */
const DATE = /(?<!\d)(?:\d{1,2}\s*[-–/.]\s*\d{1,2}\s*[-–/.]\s*(?:19|20)\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2})(?!\d)/gu;
const SCHOOL_YEAR = /(?<!\d)((?:19|20)\d{2})\s*[-–—/]\s*((?:19|20)\d{2})(?!\d)/gu;
/** A date to fill: « …… / …… / 2026 ». */
const OPEN_DATE = /^\s*(?:[.…_]+\s*\/\s*){2}(?:(?:19|20)\d{2}|[.…_]+)\s*$/u;
/** Room to write in. */
const WRITING_ROOM = /\.{2,}|[…_]/u;
const OUT_OF = /^[\s:.…_-]*\/\s*\d{1,3}(?:[.,]\d{1,2})?\s*$|^\s*\d{1,3}(?:[.,]\d{1,2})?\s*\/[\s.…_-]*$/u;
/** The first year a Word file of this kind could be written in: what is dated before is what an exam speaks of. */
const FIRST_FILE = 2007;
const HIJRI = { from: 1428, to: 1500 };
/** Whether a date or a year in it is no exam's: « 11/01/1944 », « 1956 ». */
function isPast(words: string) {
  const years = [...words.matchAll(/(?<!\d)\d{4}(?!\d)/gu)].map(([year]) => Number(year));
  const short = /(?<!\d)\d{1,2}\s*[-–/.]\s*\d{1,2}\s*[-–/.]\s*(\d{2})(?!\d)/u.exec(words);
  if (!years.length && short) years.push(2000 + Number(short[1]));
  return years.some((year) => (year < FIRST_FILE || year > 2050) && !(year >= HIJRI.from && year <= HIJRI.to && /\p{Script=Arabic}/u.test(words)));
}
/** The fields a date or a year goes in; a school year is the exam's, however old the file. */
const DATED = /^(?:date|ann[ée]e(?!\s+scolaire)|session|التاريخ|السنة(?!\s+الدراسية)|الدورة)/iu;
/** A year an exam may be of, and nothing else. */
export const isYear = (said: string) => { const words = usualFigures(said); return /^\s*20\d{2}\s*$/u.test(words) && !isPast(words); };
/** An operation between figures or places for them, a comparison, a list of figures. */
const CALCULATION = new RegExp([
  String.raw`[=≠≤≥±√<>]`,
  String.raw`(?:[\p{N})…_□]|\.{2,})\s*[+×÷*−]\s*(?:[\p{N}(…_□]|\.{2,}|$)`,
  String.raw`\p{N}\s*[-–—]\s*(?!(?:19|20)\d{2}(?!\d))\p{N}|\p{N}\s*[xX]\s*\p{N}|\p{N}\s*[;؛]\s*\p{N}|\p{N}\s*[,،]\s+\p{N}`,
].join('|'), 'u');
/**
 * Whether a line is something to work on, whatever words are beside it:
 * « 3 + 4 = …… », « 245 + 17 », « 12 ; 15 ; 18 », or figures with no word to
 * say what they are (« 1944 : …… »): a header has only a date, a year and the
 * marks so, and no room to write after them. Whether a year by itself is one
 * is for what stands around it to say (`isYear`).
 */
export function isExamWork(said: string): boolean {
  const words = usualFigures(said);
  if (!/\p{L}/u.test(words) && !OUT_OF.test(words) && /(?:19|20)\d{2}|\d\s*[-–/.]\s*\d+\s*[-–/.]\s*\d/u.test(words) && isPast(words)) return true;
  const line = words.replace(DATE, ' ')
    .replace(SCHOOL_YEAR, (years, from, to) => (Number(to) === Number(from) + 1 ? ' ' : years)).trim();
  if (CALCULATION.test(line)) return true;
  if (/\p{L}/u.test(words) || !/\p{N}/u.test(words) || OUT_OF.test(words) || OPEN_DATE.test(words) || isYear(words)) return false;
  return /\p{N}/u.test(line) || WRITING_ROOM.test(line);
}

/** A field of a header and what it is filled with, empty when that is left to write. */
export type HeaderField = { name: string; value: string };
const plain = (words: string) => words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/gu, ' ').trim();

/** The fields of a line made of a header's things alone, one after the other; null for any other line. */
function readFields(line: string): HeaderField[] | null {
  const fields: HeaderField[] = [];
  let at = pastRoom(line, 0);
  if (at === line.length) return null;
  while (at < line.length) {
    // « Nom de l'école » is no pupil's: it is looked for first.
    const about = match(ABOUT, line, at), pupil = about ? 0 : match(PUPIL, line, at);
    if (pupil) {
      let next = pastRoom(line, at + pupil), person = '';
      if (!fieldAt(line, next)) {
        person = PERSON.exec(line.slice(next))?.[0] ?? '';
        next = pastRoom(line, next + person.length);
      }
      if (next < line.length && !fieldAt(line, next) && !/^\d+\s*$/u.test(line.slice(next))) return null;
      fields.push({ name: plain(line.slice(at, at + pupil)), value: plain(person) });
      at = next;
      continue;
    }
    const exam = about ? 0 : match(EXAM, line, at);
    const named = about ? 0 : match(INSTITUTION, line, at) || exam || match(SUBJECT, line, at) || match(YEARS, line, at);
    const number = about || named ? 0 : /^\d+(?![\p{L}\d])/u.exec(line.slice(at))?.[0].length ?? 0;
    // « École, maison, jardin » is a list of words.
    if ((!about && !named && !number) || (named && /^\s*[,;]/u.test(line.slice(at + named)))) return null;
    const from = at + (about || named || number);
    if (about && ((PLAIN_WORD.test(line.slice(at, from)) && !SET_OFF.test(line.slice(from)) && !fieldAt(line, pastRoom(line, from))) || OF_LESSON.test(line.slice(from).replace(/^[\s:]+/u, '')))) return null;
    // A figure stands by itself: what goes on after it is not a header's.
    if (number && from < line.length && pastRoom(line, from) < line.length && !match(ROOM_HERE, line, from) && !fieldAt(line, pastRoom(line, from))) return null;
    const colon = /^\s*:?\s*/u.exec(line.slice(from))![0].length;
    let end = from + colon;
    while (end < line.length && !match(about ? ROOM_HERE : NAME_ENDS, line, end) && !(/[\s|,/(]/u.test(line[end - 1]) && fieldAt(line, end))) end++;
    const value = line.slice(from + colon, end).trim();
    if (value.length > (about ? VALUE.about : VALUE.named)) return null;
    if ((exam && !namesExam(value)) || (about && DATED.test(line.slice(at)) && isPast(line.slice(at, end)))) return null;
    // « Année 1944 : …… » asks what goes with it.
    if (/\p{N}\s*:$/u.test(value) && WRITING_ROOM.test(line.slice(end))) return null;
    if (about && !/^date/iu.test(line.slice(at)) && OPENS_ON.test(value)) return null;
    // « Classe : chat, lion » has words to sort.
    if (about && /[,،;]\s*\p{L}/u.test(value) && !match(SUBJECT, value, 0)) return null;
    if (about) fields.push({ name: plain(line.slice(at, from)), value: WRITING_ROOM.test(value) ? '' : plain(value) });
    at = pastRoom(line, end);
  }
  return fields;
}

const isFields = (line: string) => readFields(line) !== null;
/** The fields a header's line names: « Nom : …… Classe : CE6 ». */
export const fieldsOf = (words: string): HeaderField[] => readFields(usualFigures(words).trim()) ?? [];

/** What a header may ask for more than once. */
const MANY = /^(?:signature|appreciation|la note|notes?|التوقيع|النقطة)$/u;
/** Whether a field is the pupil's mark. */
export const isMarkField = (name: string) => /^(?:la note|notes?|(?:ال)?نقطة)$/u.test(name);
/**
 * A header names each of its fields once. Where one comes again with
 * something else in it (« Nom : Ali », then « Nom : Sara »), or is left to
 * write twice, they are what the exam is about. `filled`: the first was left
 * to write and is the pupil's, the next one's are the exam's.
 */
export function namedAgain(before: readonly HeaderField[], next: readonly HeaderField[]): 'filled' | 'both' | null {
  const again = next.flatMap((field) => before.filter((one) => one.name === field.name && !MANY.test(one.name) && (one.value !== field.value || !field.value)).map((one) => ({ one, field })));
  return again.length ? (again.some(({ one, field }) => !one.value && field.value) ? 'filled' : 'both') : null;
}
/** The same among lines that go together. */
export const repeatsField = (lines: readonly string[]) => {
  const fields = lines.flatMap(fieldsOf);
  return fields.some((field, index) => namedAgain(fields.slice(0, index), [field]) !== null);
};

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
  return usualFigures(words).split(/[\n\u2028]/u).some((each) => {
    const line = each.trim();
    if (!/\p{L}/u.test(line) || correctionLabel(line)) return false;
    return (/[?؟!]/u.test(line) && !/^\P{L}*(?:bonne chance|bon courage|bon travail|بالتوفيق|حظ سعيد)\P{L}*$/iu.test(line)) || VERBS.test(plainArabic(line)) || /^\d+\s*[).-]\s*\p{L}/u.test(line)
      || (/\p{L}\s*\.$/u.test(line) && (line.match(/\p{L}+/gu)?.length ?? 0) >= 4) || speaksOfName(line);
  });
}

/** Whether a line is a header's through and through: its fields, the school, the exam's name. */
export const isHeaderLine = (words: string) => {
  const line = usualFigures(words).trim();
  return correctionLabel(line) !== null || (!isExamWork(line) && isFields(line) && !asksPupils(line));
};
/** Whether it opens as the exam's name does, with words of its own: over the fields, « Évaluation sur les volcans » is its title. */
export const mayNameExam = (words: string) => {
  const line = usualFigures(words).trim();
  return match(EXAM, line, 0) > 0 && line.length <= VALUE.named && !isExamWork(line) && !asksPupils(line) && !isFields(line);
};
/** Whether it opens with the school or who it answers to: « École Al Amal », « مدرسة الأمل ». */
export const isInstitutionLine = (words: string) => match(INSTITUTION, words.trim(), 0) > 0 && isHeaderLine(words);

/** Whether it is of what stands over the fields: the school, the exam's name, its subject, the school year. */
export const isLetterhead = (words: string) => {
  const line = usualFigures(words).trim();
  return (/^(?:ann[ée]e scolaire|السنة الدراسية|الموسم الدراسي)/iu.test(line) || [INSTITUTION, EXAM, SUBJECT, YEARS].some((pattern) => match(pattern, line, 0) > 0)) && isHeaderLine(words);
};
/** Whether it names a field and leaves what goes in it to another cell: « Nom », « Classe : ». */
export const isOpenLabel = (words: string) => {
  const line = usualFigures(words).trim();
  const field = fieldAt(line, 0);
  return field > 0 && /^\s*:?\s*$/u.test(line.slice(field));
};
/** What a header's field is filled with in a cell beside it: a class, a date, the teacher. Never a pupil's name, which a lesson's table has too. */
export const isFieldValue = (words: string) => {
  const line = usualFigures(words).trim();
  return /^(?:cp|ce\s?\d|cm\s?\d|\d\s*(?:[èe]me|e|ac|bac))(?:\s?(?:[A-Z]|\/?\s?\d))?$/iu.test(line) || (/\d/u.test(line) && !line.replace(DATE, '').trim() && !isPast(line))
    || /^(?:mme|mlle|mr?\.?|prof\.?|الأستاذة?)\s+\p{L}[\p{L}'’.-]*(?:\s+\p{L}[\p{L}'’.-]*)?$/iu.test(line);
};
/** « 45 دقيقة », « Une heure : 60 min »: how long the exam is, however the rest is written. */
export const tellsDuration = (words: string) => words.trim().length <= VALUE.about && /\p{N}\s*(?:min(?:utes?)?|h(?:eures?)?|دقيقة|دقائق|ساعة)(?!\p{L})/iu.test(words);

/** What a header is known by: without one of these, fields and names alone are the exam's (« Date : …… », « Unité 2 »). */
const KNOWN_BY = /(?<!\p{L})(?:(?:pr[ée])?noms?|[ée]l[èe]ve|classe|niveau|ann[ée]e scolaire|notes?|n\s*[°º] d['’]examen|contr[ôo]les?|[ée]valuations?|examens?|[ée]preuves?|devoirs?|tests?|interrogations?|royaume|minist[eè]re|acad[ée]mie|direction|d[ée]l[ée]gation|ال[اإ]سم|اسم التلميذ|النسب|رقم الامتحان|القسم|المستوى|السنة|النقطة|(?:ال)?امتحان|(?:ال)?فرض|(?:ال)?مراقبة|(?:ال)?تقويم|(?:ال)?اختبار|(?:ال)?مملكة|(?:ال)?وزارة|(?:ال)?أكاديمية|(?:ال)?مديرية)(?!\p{L})/iu;
/** A school by its name: « École Al Amal », « Lycée 11 janvier », unlike « École buissonnière ». */
const SCHOOL_NAME = /^(?:[ée]cole|groupe scolaire|[ée]tablissement|coll[eè]ge|lyc[ée]e|institution)\s+(?:priv[ée]e?\s+|primaire\s+)?(?:\p{Lu}|\d{1,2}\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)(?!\p{L}))|^(?:ال)?(?:مدرسة|مؤسسة|مجموعة|ثانوية|إعدادية)\s+\p{L}/u;
export const isHeaderKnown = (words: string) => KNOWN_BY.test(words) || SCHOOL_NAME.test(words.trim().replace(/^\p{L}/u, (first) => first.toLowerCase()).replace(/^groupe Scolaire/u, 'groupe scolaire'));
/**
 * Whether a line of text, all of it a header's words, may be the exam's all
 * the same: a subject that goes on (« Histoire d'un loup »), a school that is
 * no one's (« École buissonnière »).
 */
export const mayBeLesson = (words: string) => {
  const line = words.trim();
  const subject = match(SUBJECT, line, 0);
  return subject ? !/^\s*(?:$|[–—-]|\d|\(|(?:cp|ce|cm)\s?\d?(?!\p{L}))/iu.test(line.slice(subject)) : match(INSTITUTION, line, 0) > 0 && !isHeaderKnown(line);
};

/** The words of a lesson, in a table that is no header though it has « Nom » over a column. */
const LESSON = /(?<!\p{L})(?:verbes?|adjectifs?|d[ée]terminants?|pronoms?|adverbes?|articles?|phrases?|sujet|compl[ée]ments?|singulier|pluriel|masculin|f[ée]minin|(?:ال)?فعل|(?:ال)?فاعل|(?:ال)?حرف|(?:ال)?جملة|(?:ال)?صفة|(?:ال)?مفرد|(?:ال)?جمع|(?:ال)?مذكر|(?:ال)?مؤنث)(?!\p{L})/iu;
/** In a header's table, a short line that says nothing else may be its title: it stands with the fields around it. */
const TITLE_LENGTH = 90;
export const mayBeTitle = (words: string) => words.trim().length <= TITLE_LENGTH && !asksPupils(words) && !isExamWork(words) && !LESSON.test(words) && !/[,،;؛]|^\P{L}*\p{Ll}/u.test(words)
  && !/(?<!\p{L})(?:(?:pr[ée])?noms?|ال[اإ]سم|النسب)(?!\p{L})/iu.test(words);
