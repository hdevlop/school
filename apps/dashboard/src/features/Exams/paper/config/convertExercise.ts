import { EXAM_PAPER_LIMITS, type ExamPaperQuestion, type FreeTableBlock } from '@sms/contracts';
import { beginningsIn, beginsAt, isRoom, linesOf, type Asked, type Line } from './convertDrawings';
import { blankAnswers, createQuestion, emptyPaper, hasBlank, newPaperId, spreadPoints, withoutSub } from './examPaperModel';
import { EXERCISE_NAME, exerciseNumber } from './exerciseNames';
import { mergeWords, PRINTED_LABELS } from './paperImportMerge';
import { convertSource, guessConvertType, leadingNumber, letterMark, proposeQuestion, SUB_LETTERS } from './writingQuestion';
import { writtenPoints } from './writtenPoints';

/**
 * An exercise a table frames (« التمرين 1 : أختبر فرضياتي (4 ن) »), as the
 * writing sets it whatever the AI answered: its title and what it says before
 * its questions, their letters, and the marks printed beside each. Questions
 * of several kinds in one exercise (boxes to tick, then a sentence to
 * complete) stay together under its number, in the writing's order.
 */

/** Whether a line names an exercise, whether it is the first of a series (« Exercice 1 », « التمرين الأول »), and its marks. */
export function exerciseIn(line: string): { first: boolean; points: number } | null {
  const number = exerciseNumber(line);
  return number === null ? null : { first: number === 1, points: writtenPoints(line)?.value ?? 0 };
}

const telling = (word: string) => word.length > 2 || /\p{N}/u.test(word);
/** A line without the marks written in it. */
export const withoutMarks = (line: string) => { const mark = writtenPoints(line); return (mark ? `${line.slice(0, mark.start)} ${line.slice(mark.end)}` : line).replace(/\s+/gu, ' ').trim(); };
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

/** The question under its exercise's own heading, « Exercice 3 : Je complète »: in place of the title the AI gave alone, else over its words. */
export function headedBy(made: ExamPaperQuestion, heading: string): ExamPaperQuestion {
  const [first] = made.prompt.split('\n');
  if (first.trim() === heading) return made;
  const there = new Set(mergeWords(heading));
  const words = mergeWords(first);
  const title = titleOf(heading);
  const cut = words.length && words.every((word) => there.has(word)) ? first.length : title && first.startsWith(title) ? title.length : 0;
  if (!cut) return under(made, heading);
  const prompt = `${heading}${made.prompt.slice(cut)}`;
  if (prompt.length > EXAM_PAPER_LIMITS.prompt) return made;
  const shift = heading.length - cut;
  return { ...made, prompt, ...(made.underline ? { underline: made.underline.filter((run) => run.start >= cut).map((run) => ({ ...run, start: run.start + shift, end: run.end + shift })) } : {}) };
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

const itemWords = (made: ExamPaperQuestion) => new Set(mergeWords([
  ...made.choices.map((choice) => choice.text), ...made.pairs.flatMap((pair) => [pair.left, pair.right]), ...made.sentences, ...made.table.columns, ...made.table.rows.flat(),
].join('\n').replace(/[{}]/gu, '')));

/**
 * What the writing asks after a question's answers, once they are given: the
 * AI put it in the instruction, where it would print over them, or left it
 * out. It is a question of its own, with its words as written; a line left
 * out is one only when it has a blank to complete.
 */
function withFollowing(questions: readonly Asked[], lines: readonly Line[]): Asked[] {
  const begins = beginningsIn(questions, lines);
  const known = wordsIn(questions.map(({ made }) => made));
  return questions.flatMap((question, index) => {
    const { made } = question;
    const items = itemWords(made);
    if (!items.size) return [question];
    const end = begins[index + 1] ?? lines.length;
    const own = lines.map((line, at) => ({ at, text: line.text.trim(), words: mergeWords(line.text) })).slice(begins[index], end);
    const last = own.findLast(({ words }) => words.length > 0 && words.filter((word) => items.has(word)).length >= words.length * 0.6);
    if (!last) return [question];
    const after = own.filter(({ at, text }) => at > last.at && !isRoom(text));
    // The instruction's lines that stand after the answers in the writing, but never its first.
    const prompt = made.prompt.split('\n');
    const holds = (line: string, words: readonly string[]) => beginsAt(new Set(mergeWords(line)), { words }) > 0;
    const before = own.filter(({ at }) => at <= last.at);
    const moved = prompt.map((line, at) => at > 0 && !before.some(({ words }) => holds(line, words)) && after.some(({ words }) => holds(line, words)));
    const following = after.filter(({ text, words }) => prompt.some((line, at) => moved[at] && holds(line, words))
      || (hasBlank(text) && words.some((word) => telling(word) && !known.has(word))));
    if (!following.length || (moved.some(Boolean) && (made.underline || made.linePictures))) return [question];
    const text = following.map((line) => withoutMarks(line.text)).join('\n');
    const blanks = following.every((line) => hasBlank(line.text));
    const room = own.filter((line) => line.at > following[0].at && isRoom(line.text)).length;
    const points = spreadPoints(made.points, 2) ?? [made.points, 0];
    return [
      { ...question, made: { ...made, points: points[0], prompt: prompt.filter((_, at) => !moved[at]).join('\n') } },
      {
        made: createQuestion(blanks ? 'fill_blank' : 'short_answer', { prompt: text, points: points[1], ...(blanks ? {} : { lines: room }), ...(made.sub ? { sub: true } : {}) }),
        read: { ...question.read, choices: [], pairs: [], linePictures: undefined, pictures: undefined, image: undefined },
        placed: new Set<number>(),
      },
    ];
  });
}

/** A question without its instruction's first line: what was set on the others follows them. */
function withoutFirstLine(made: ExamPaperQuestion): ExamPaperQuestion {
  const cut = made.prompt.indexOf('\n') + 1;
  return {
    ...made, prompt: made.prompt.slice(cut),
    ...(made.underline ? { underline: made.underline.filter((run) => run.start >= cut).map((run) => ({ ...run, start: run.start - cut, end: run.end - cut })) } : {}),
    ...(made.linePictures ? { linePictures: made.linePictures.slice(1) } : {}),
  };
}

/**
 * An exercise's several questions, with no letter of their own, set under its
 * title: `from`, the first of them, 1 when the AI gave the title a question
 * already. Those the writing numbers (« 1. Cite… », « 2. Écris… ») print a
 * letter instead. Null when they are not found each at a line of its own, or
 * when only some are numbered: the others may be a numbered one's own parts.
 */
function groupedFrom(questions: readonly Asked[], lines: readonly Line[]): { own: Asked[]; from: number } | null {
  if (questions.length < 2) return null;
  const heading = new Set(mergeWords(lines[0].text));
  const own = [...questions];
  const [first, ...others] = own[0].made.prompt.split('\n');
  if (others.some((line) => line.trim()) && mergeWords(first).every((word) => heading.has(word))) own[0] = { ...own[0], made: withoutFirstLine(own[0].made) };
  const begins = beginningsIn(own, lines);
  const { made, read } = own[0];
  const numbers = begins.map((at) => leadingNumber(lines[at].text)?.value);
  const said = new Set(lines.slice(0, begins[1]).flatMap(({ text }) => mergeWords(text)));
  // The first of two numbered questions is one of them, never the title over them.
  const isHead = made.type === 'short_answer' && !read.lines && (numbers[0] === undefined || numbers[1] === undefined) && (begins[0] === 0 || !made.points)
    && !lines.slice(0, begins[1]).some(({ text }) => isRoom(text)) && mergeWords(made.prompt).every((word) => said.has(word));
  const from = isHead ? 1 : 0;
  const at = begins.slice(from);
  if (at.length < 2 || new Set(at).size < at.length || at.includes(0)) return null;
  const given = numbers.slice(from);
  const numbered = given.every((number, index) => number !== undefined && (index === 0 || number > given[index - 1]!));
  if (!numbered && (given.some((number) => number !== undefined) || questions.some(({ made: { sub } }) => sub))) return null;
  // The title alone has no room to answer in.
  if (isHead) own[0] = { ...own[0], made: { ...made, lines: 0 } };
  return { own, from };
}

/** The lines each numbered question of an exercise takes, « 1. … » right under its heading, then « 2. … »; none when it does not number its questions so. */
function numberedSections(lines: readonly Line[]): Line[][] {
  const sections: Line[][] = [];
  let style = '';
  for (const line of lines.slice(1)) {
    const number = leadingNumber(line.text);
    if (number && number.value === sections.length + 1 && (!sections.length || number.style === style)) { sections.push([line]); style = number.style; }
    else if (sections.length) sections.at(-1)!.push(line);
    else return [];
  }
  return sections.length > 1 && lines.every(({ column }) => column === 0) ? sections : [];
}

/** A numbered question made from its own lines, without the AI; null when it cannot be. */
function writtenSection(section: readonly Line[], read: Asked['read']): Asked | null {
  // Its lettered lines may be answers or questions: only the AI tells.
  if (section.slice(1).some(({ text }) => letterMark(text))) return null;
  const id = newPaperId();
  const text = section.map((line) => line.text.trim()).join('\n');
  const source = convertSource({ ...emptyPaper(), freeBlocks: [{ kind: 'text', id, partId: null, beforeQuestionId: null, paragraphs: text.split('\n') }] }, { partId: null, beforeQuestionId: null, id, start: 0, end: text.length });
  if (!source) return null;
  const guess = guessConvertType(source);
  const type = guess === 'short_answer' && section.some((line) => !isRoom(line.text) && hasBlank(line.text)) ? 'fill_blank' : guess;
  const { question, refused } = proposeQuestion(source, type, { recognise: true });
  if (refused) return null;
  return {
    made: { ...withoutSub(question), points: 0, ...(type === 'short_answer' ? { lines: section.filter((line) => isRoom(line.text)).length } : {}) },
    read: { ...read, choices: [], pairs: [], linePictures: undefined, pictures: undefined, image: undefined },
    placed: new Set<number>(),
  };
}

/**
 * An exercise's questions as the writing numbers them, one for each number:
 * the AI's when it says what those lines say, no more and no less, else one
 * made from the lines themselves. The AI may run two together, mix their
 * words or leave one out; the numbers on the paper say where each begins.
 * Null when they number the lines of one question, whose instruction is the
 * heading: « Exercice 2 : Réponds par vrai ou faux », then its statements.
 */
function sectionedFrom(questions: readonly Asked[], lines: readonly Line[]): { own: Asked[]; begins: number[] } | null {
  const sections = numberedSections(lines);
  if (!sections.length) return null;
  const heading = new Set(mergeWords(lines[0].text));
  const printed = new Set(mergeWords(PRINTED_LABELS.join('\n')));
  const given = questions.map((question) => {
    const [first, ...others] = question.made.prompt.split('\n');
    return others.some((line) => line.trim()) && mergeWords(first).every((word) => heading.has(word)) ? { ...question, made: withoutFirstLine(question.made) } : question;
  });
  const ofHeading = ({ made }: Asked) => made.type !== 'short_answer' && mergeWords(made.prompt).every((word) => heading.has(word));
  const lineEach = sections.every((section) => section.filter(({ text }) => !isRoom(text)).length === 1);
  if (given.every(ofHeading) || (lineEach && given.length === 1 && given[0].made.type !== 'short_answer')) return null;
  const own = sections.map((section) => {
    const said = new Set(mergeWords(section.map(({ text }) => { const line = withoutMarks(text); return line.slice(leadingNumber(line)?.text.length ?? 0); }).join('\n')));
    const same = given.filter(({ made }) => {
      const words = wordsIn([made]);
      return words.size > 0 && [...words].every((word) => said.has(word) || !telling(word)) && [...said].every((word) => words.has(word) || printed.has(word) || !telling(word));
    });
    return same.length === 1 ? { ...same[0], made: withoutSub(same[0].made) } : writtenSection(section, questions[0].read);
  });
  return own.every((question) => question !== null) && new Set(own.map(({ made }) => made.id)).size === own.length ? { own, begins: sections.map(([line]) => lines.indexOf(line)) } : null;
}

/** The questions the AI made of one instruction's lines, « Complète : » said again over each, as the one the writing asks. */
function withoutRepeats(questions: readonly Asked[], lines: readonly Line[]): Asked[] {
  const plain = ({ made }: Asked) => made.type === 'fill_blank' && !made.underline && !made.linePictures && !made.image && !made.shape;
  const said = (text: string) => mergeWords(text).join(' ');
  return questions.reduce<Asked[]>((kept, question) => {
    const before = kept.at(-1);
    const [first, ...rest] = question.made.prompt.split('\n');
    const repeated = before && plain(before) && plain(question) && rest.length > 0 && said(first) && said(first) === said(before.made.prompt.split('\n')[0])
      && lines.filter(({ text }) => said(text) === said(first)).length === 1;
    const prompt = repeated ? [before.made.prompt, ...rest].join('\n') : '';
    if (!repeated || prompt.length > EXAM_PAPER_LIMITS.prompt) return [...kept, question];
    const answers = [...blankAnswers(before.made), ...blankAnswers(question.made)];
    return [...kept.slice(0, -1), { ...before, made: { ...before.made, prompt, points: before.made.points + question.made.points, expected: answers.some((answer) => answer.trim()) ? answers.join('\n') : '' } }];
  }, []);
}

/** The questions of a table's exercise, with its title, its words before them, their letters and their marks. `numbers`: its pictures, as the AI was shown them. */
export function withExercise(questions: readonly Asked[], table: FreeTableBlock, numbers: readonly number[]): Asked[] {
  const lines = linesOf(table).filter(({ text }) => text.trim());
  const heading = lines[0]?.text ?? '';
  if (!questions.length || !EXERCISE_NAME.test(heading)) return [...questions];
  const sectioned = sectionedFrom(questions, lines);
  let own = sectioned?.own ?? withFollowing(withoutRepeats(questions, lines), lines);
  let begins = sectioned?.begins ?? beginningsIn(own, lines);
  // Its name and number stay as the paper writes them.
  const named = withoutMarks(heading);

  let from = sectioned ? 0 : letteredFrom(begins, lines);
  if (from < 0) {
    const grouped = groupedFrom(own, lines);
    if (grouped) { ({ own, from } = grouped); begins = beginningsIn(own, lines); }
  }
  if (from >= 0) {
    own = own.map((question, index) => {
      if (index < from) return question;
      // The letter printed stands for the writing's own, or for its number.
      const number = leadingNumber(question.made.prompt);
      const mark = letterMark(question.made.prompt) ?? (number && number.value === leadingNumber(lines[begins[index]].text)?.value ? number : null);
      return { ...question, made: { ...question.made, sub: true, ...(mark && !question.made.underline && !question.made.linePictures ? { prompt: question.made.prompt.slice(mark.text.length) } : {}) } };
    });
    // Their exercise's words over them, as written, where the AI gave none of them or only some.
    const asked = wordsIn(own.slice(from).map(({ made }) => made));
    const intro = lines.slice(1, begins[from]).filter(({ text }) => !isRoom(text) && mergeWords(text).some((word) => telling(word) && !asked.has(word))).map(({ text }) => text.trim());
    const words = [named, ...intro].join('\n');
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
      begins = sectioned ? [0, ...begins] : beginningsIn(own, lines);
    }
    own[0] = { ...own[0], made: withoutSub(own[0].made) };
  }
  // One question, or one over its sub-questions: the exercise's heading is its first line.
  if (own.slice(1).every(({ made }) => made.sub)) own[0] = { ...own[0], made: headedBy(own[0].made, named) };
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
    const agreed = read === whole! - given && waiting.every((index) => own[index].made.points > 0);
    waiting.forEach((index, at) => points.set(index, agreed ? own[index].made.points : shares[at]));
  }
  const total = [...points.values()].reduce((sum, value) => sum + value, 0);
  if (whole && total !== whole) return own;
  return own.map((question, index) => ({ ...question, made: { ...question.made, points: isHead[index] ? 0 : points.get(index)! } }));
}
