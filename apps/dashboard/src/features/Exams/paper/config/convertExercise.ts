import { EXAM_PAPER_LIMITS, type ExamPaperQuestion, type FreeTableBlock } from '@sms/contracts';
import { beginningsIn, isRoom, linesOf, type Asked, type Line } from './convertDrawings';
import { createQuestion, spreadPoints, withoutSub } from './examPaperModel';
import { mergeWords } from './paperImportMerge';
import { letterMark, SUB_LETTERS, writtenPoints } from './writingQuestion';

/**
 * An exercise a table frames (« التمرين 1 : أختبر فرضياتي (4 ن) »), as the
 * writing sets it whatever the AI answered: its title and what it says before
 * its questions, their letters, and the marks printed beside each.
 */

const NAME = '(?:exercices?|exercises?|ejercicios?|activit(?:é|e|y)s?|(?:ال)?تمرين|(?:ال)?نشاط)(?![\\p{L}])';
/** « Exercice 2 : », « تمرين 2 - »: how a paper names an exercise, which the question's own number stands for. */
export const EXERCISE_NAME = new RegExp(`^\\s*${NAME}\\s*(?:n\\s*[°º]|رقم)?\\s*\\p{N}*\\s*[:.)\\-–]*`, 'iu');
const NUMBERED = new RegExp(`^\\s*${NAME}\\s*(?:n\\s*[°º]|رقم)?\\s*(?:([0-9٠-٩]{1,2})(?!\\p{N})|(premier|الأول|الاول)(?!\\p{L})|\\p{L}+)`, 'iu');
/** Whether a line names an exercise, whether it is the first of a series (« Exercice 1 », « التمرين الأول »), and its marks. */
export function exerciseIn(line: string): { first: boolean; points: number } | null {
  const found = NUMBERED.exec(line);
  if (!found || !(found[1] || found[2])) return null;
  return { first: Boolean(found[2]) || found[1] === '1' || found[1] === '١', points: writtenPoints(line)?.value ?? 0 };
}

const telling = (word: string) => word.length > 2 || /\p{N}/u.test(word);
const withoutMarks = (line: string) => { const mark = writtenPoints(line); return (mark ? `${line.slice(0, mark.start)} ${line.slice(mark.end)}` : line).replace(/\s+/gu, ' ').trim(); };
/** What an exercise is called, without its name, its number and its marks. */
const titleOf = (heading: string) => withoutMarks(heading).replace(EXERCISE_NAME, '').trim();
const wordsIn = (questions: readonly ExamPaperQuestion[]) => new Set(mergeWords(questions.flatMap((made) => [
  made.prompt, ...made.choices.map((choice) => choice.text), ...made.pairs.flatMap((pair) => [pair.left, pair.right]), ...made.sentences, ...made.table.columns, ...made.table.rows.flat(),
]).join('\n').replace(/[{}]/gu, '')));

/** Whether the AI's title of a part is only this exercise's own heading: it is the question's then, not a part's. */
export function isHeading(title: string, table: FreeTableBlock) {
  const heading = linesOf(table).find(({ text }) => text.trim())?.text ?? '';
  const there = new Set(mergeWords(heading));
  return EXERCISE_NAME.test(heading) && mergeWords(title).every((word) => there.has(word));
}

/** Words put over a question's own: what was set on its lines follows them. */
function under(made: ExamPaperQuestion, words: string): ExamPaperQuestion {
  const prompt = `${words}\n${made.prompt}`;
  if (prompt.length > EXAM_PAPER_LIMITS.prompt) return made;
  const shift = words.length + 1;
  return {
    ...made, prompt,
    ...(made.underline ? { underline: made.underline.map((run) => ({ ...run, start: run.start + shift, end: run.end + shift })) } : {}),
    ...(made.linePictures ? { linePictures: [...words.split('\n').map(() => ''), ...made.linePictures] } : {}),
  };
}

/** Which questions begin at a lettered line, « أ - … », « b) … », when their letters follow from the first. */
function letteredFrom(begins: readonly number[], lines: readonly Line[]) {
  const letters = begins.map((at) => letterMark(lines[at]?.text ?? '')?.letter.toLowerCase().replace('ا', 'أ'));
  const from = letters.findIndex(Boolean);
  const own = from < 0 ? [] : letters.slice(from);
  const follow = SUB_LETTERS.some((alphabet) => own.every((letter, index) => letter === alphabet[index]));
  // One question over them at most, and each at a line of its own.
  return own.length > 1 && from <= 1 && follow && new Set(begins.slice(from)).size === own.length ? from : -1;
}

/** The questions of a table's exercise, with its title, its words before them, their letters and their marks. `numbers`: its pictures, as the AI was shown them. */
export function withExercise(questions: readonly Asked[], table: FreeTableBlock, numbers: readonly number[]): Asked[] {
  const lines = linesOf(table).filter(({ text }) => text.trim());
  const heading = lines[0]?.text ?? '';
  if (!questions.length || !EXERCISE_NAME.test(heading)) return [...questions];
  let own = [...questions];
  let begins = beginningsIn(own, lines);
  const title = titleOf(heading);

  const from = letteredFrom(begins, lines);
  if (from >= 0) {
    own = own.map((question, index) => {
      if (index < from) return question;
      const letter = letterMark(question.made.prompt);
      return { ...question, made: { ...question.made, sub: true, ...(letter && !question.made.underline && !question.made.linePictures ? { prompt: question.made.prompt.slice(letter.text.length) } : {}) } };
    });
    // Their exercise's words over them, as written, where the AI gave none of them or only some.
    const intro = lines.slice(1, begins[from]).filter(({ text }) => !isRoom(text)).map(({ text }) => text.trim());
    const words = [title, ...intro].filter(Boolean).join('\n');
    const head = from ? own[0].made : null;
    const there = head ? wordsIn([head]) : new Set<string>();
    const lost = mergeWords(words).some((word) => telling(word) && !there.has(word));
    const plain = !head || (head.type === 'short_answer' && !head.underline && !head.linePictures);
    if (lost && plain && words.length <= EXAM_PAPER_LIMITS.prompt) {
      if (head) own[0] = { ...own[0], made: { ...head, prompt: words, lines: 0 } };
      else {
        // A picture printed over the questions is what they are all about.
        const first = own[0];
        const row = lines[begins[0]].row;
        const number = first.read.pictures?.[0];
        const over = Boolean(first.made.image && number && table.pictures?.some((picture, index) => numbers[index] === number && picture.row < row));
        const { image, ...rest } = first.made;
        own = [{
          made: createQuestion('short_answer', { prompt: words, points: 0, lines: 0, ...(over && image ? { image } : {}) }),
          read: { ...first.read, choices: [], pairs: [], linePictures: undefined, pictures: over ? first.read.pictures : undefined },
          placed: new Set(over ? [number!] : []),
        }, over ? { ...first, made: rest, placed: new Set([...first.placed].filter((picture) => picture !== number)) } : first, ...own.slice(1)];
      }
      begins = beginningsIn(own, lines);
    }
    own[0] = { ...own[0], made: withoutSub(own[0].made) };
  }
  // One question, or one over its sub-questions: the exercise's title is its first line.
  if (own.slice(1).every(({ made }) => made.sub)) {
    const there = wordsIn(own.map(({ made }) => made));
    if (mergeWords(title).some((word) => telling(word) && !there.has(word))) own[0] = { ...own[0], made: under(own[0].made, title) };
  }
  return withMarks(own, begins, lines);
}

/** Each question's points as the writing prints them: beside its lines, else its share of the exercise's. Those the AI read stay when the marks printed do not add up. */
function withMarks(own: Asked[], begins: readonly number[], lines: readonly Line[]): Asked[] {
  const whole = writtenPoints(lines[0].text)?.value;
  const printed = own.map((_, index) => lines.slice(Math.max(1, begins[index]), begins[index + 1] ?? lines.length).reduce((sum, { text }) => sum + (writtenPoints(text)?.value ?? 0), 0));
  const isHead = own.map(({ made }, index) => !made.sub && Boolean(own[index + 1]?.made.sub));
  const priced = own.flatMap((_, index) => (isHead[index] ? [] : [index]));
  // Two that begin at one line cannot be told apart by it.
  if (priced.length > 1 && new Set(priced.map((index) => begins[index])).size < priced.length) return own;
  const points = new Map(priced.filter((index) => printed[index] > 0).map((index) => [index, printed[index]]));
  if (whole && priced.length === 1) points.set(priced[0], whole);
  const given = [...points.values()].reduce((sum, value) => sum + value, 0);
  const waiting = priced.filter((index) => !points.has(index));
  if (waiting.length) {
    // Those the AI already shared so are left as it read them.
    const read = waiting.reduce((sum, index) => sum + own[index].made.points, 0);
    const shares = whole && whole > given ? spreadPoints(whole - given, waiting.length) : null;
    if (!shares) return own;
    waiting.forEach((index, at) => points.set(index, read === whole! - given && own[index].made.points > 0 ? own[index].made.points : shares[at]));
  }
  const total = [...points.values()].reduce((sum, value) => sum + value, 0);
  if (whole && total !== whole) return own;
  return own.map((question, index) => ({ ...question, made: { ...question.made, points: isHead[index] ? 0 : points.get(index)! } }));
}
