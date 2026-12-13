import {
  EXAM_PAPER_LIMITS as limits,
  EXAM_PAPER_MARK_VALUES,
  EXAM_PAPER_REVIEW_VALUES,
  type ExamPaperReview,
  EXAM_QUESTION_TYPE_VALUES,
  type ExamPaperImport,
  type ExamPaperImportRequest,
  type ExamPaperMark,
  type ExamQuestionType,
  type ImportedPart,
  type ImportedQuestion,
} from '@sms/contracts';

/**
 * Reading an exam paper with an AI model: what it is asked, in what shape it
 * answers, and its answer brought within the paper's limits. The model is
 * sent only what the teacher gave; it answers questions without ids, which
 * the builder gives them as it adds them.
 */

const str = { type: 'string' } as const;
const strings = { type: 'array', items: str } as const;
const integers = { type: 'array', items: { type: 'integer' } } as const;
const object = (properties: Record<string, unknown>) =>
  ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties }) as const;

/**
 * A question as the model writes it: its type, its instruction alone, the
 * points printed (0 when none are), a note when the model is unsure, the
 * lines printed under the instruction, then each type's own fields, named for
 * what they hold and given in the order the paper printed them, with the
 * answer apart (a reorder's right order, a matching's links).
 *
 * One flat form, every field present: separate forms per type (`anyOf`) are
 * what the model was meant to get, but Anthropic's strict output refuses
 * their compiled grammar as too large past about six small forms, measured
 * 2026-12-12; this one passes. `readQuestion` reads each type's fields and
 * keeps on the paper what the model put in a field its type does not print.
 */
const QUESTION = object({
  type: { type: 'string', enum: [...EXAM_QUESTION_TYPE_VALUES] },
  instruction: str,
  points: { type: 'number' },
  check: { type: 'string', enum: ['', ...EXAM_PAPER_REVIEW_VALUES] },
  lines: strings,
  answerLines: { type: 'integer' },
  mark: { type: 'string', enum: [...EXAM_PAPER_MARK_VALUES] },
  choices: { type: 'array', items: object({ text: str, correct: { type: 'boolean' } }) },
  rows: { type: 'array', items: object({ text: str, answer: str }) },
  example: { type: 'boolean' },
  sentences: strings,
  correctOrder: integers,
  left: strings,
  right: strings,
  links: integers,
  columns: strings,
  cells: { type: 'array', items: strings },
  words: strings,
});

/** The JSON the model must answer: every field present, as strict structured output requires. */
export const EXAM_PAPER_IMPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['readingText', 'parts'],
  properties: {
    readingText: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['title', 'body'],
      properties: { title: str, body: str },
    },
    parts: {
      type: 'array',
      items: object({ title: str, questions: { type: 'array', items: QUESTION } }),
    },
  },
} as const;

/**
 * What the model is told. Measured 2026-12-12 on four papers (Arabic reading,
 * Arabic mathematics, French reading, and a French layout the paste rules do
 * not read), twice each: claude-haiku-5.5 read 7 of 8 with every question
 * type right and every result saved; gpt-oss-120b read 5 of 8. Then on four
 * Arabic Word papers of the school, which the per-type forms were made for.
 * Its last paragraph, measured 2026-12-13 five times on a two-page Arabic PDF:
 * the model thought about a sixth less and read the same paper (about 12%
 * cheaper); on Word papers it made no difference either way.
 */
export const EXAM_PAPER_IMPORT_INSTRUCTIONS = `You convert a primary-school exam paper (Moroccan school, Arabic or French) into JSON for an exam editor. The paper is given as the text of a Word file, a PDF, or photos of its pages in order.

Copy the paper's words exactly, in its language; never translate or correct them. Leave out the school header (school, year, name and class lines, exam title lines), page numbers and closing wishes ("بالتوفيق", "Bon courage"). Ignore anything a pupil wrote by hand. In a Word file's text, a line of tab-separated cells is a table row, its cells in reading order.

readingText: the reading passage, if the paper has one (paragraphs to read, not questions), with its title if it has one; paragraphs separated by a line break. Else null.
parts: the paper's sections (I. Lecture, II. Grammaire, الفهم, التراكيب, ...), with their titles as printed. A paper without sections is one part with an empty title.

Each question has every field below; a field its type does not use is "", [], 0 or false (mark "underline"). Every question has:
- instruction: the question's instruction alone, without its number and its points, on one line.
- points: the points printed ("(2ن)", "(2 pts)", "/2", "= 2ن"); 0 when the paper prints none.
- check: "" when the question is read as printed; else the one reason the teacher should check it: "picture" (a picture you could not copy), "drawing" (a drawing, figure or chart you could not copy), "unclear" (words you could not read for sure), "table" (a table you had to rebuild), "type" (you were unsure of the type), "answer" (you gave the answer).
- lines: what the paper prints under the instruction, one item per printed line, in order (a sentence, a line of a text to complete, a heading such as "المقدمة :" or "Introduction :"). Never join lines, never put the instruction in them; [] when nothing is printed under it.

Write { and } only around the words of a mark question; write the paper's own braces or quotation marks as « ».
Never answer the paper: correct is true only on an answer the paper marks, answer and a row's answer stay "" unless printed. Only reorder, matching, classify and mark carry their answer, since the editor prints them from it; the teacher checks it.

A question is everything from its number to the next number, the lines under a drawing included: never split it into two, except a numbered question with lettered sub-questions (أ، ب / a), b)) is one question per sub-question, in order: the first has the numbered question's words as its instruction and its own words, letter included, as its first line, the others their own words, letter included, as instruction; the numbered question's points are shared between them unless each prints its own.

Types, and the fields each uses besides those:
- fill_blank: sentences or a text with gaps, each gap written "....."; a box to write a punctuation mark or sign in (مربع, case) written "□". Short questions each with its own wording and a dotted answer ("ما هو جمع : حديقة : .....") are lines of one fill_blank, each kept word for word.
- short_answer: a question answered on lines; answerLines = the answer lines printed (2 when not clear). writing: a written production; answerLines = the lines asked (8 when not clear). - mark: words to underline or circle (Souligne, Entoure, ضع خطا تحت, ضع دائرة حول): the sentences in lines, each word the pupil must mark between braces (choose them from the instruction), "Karim {marche} vite."; mark = underline or circle.
- mcq: answers to choose (a), b), ☐ boxes, "o" bullets) in choices; a sentence the answers complete goes in lines. Options listed with dashes under an instruction to write (اكتب, Écris) beside a dotted line are not an mcq: short_answer, the options in lines without the dots, answerLines 1.
- true_false: statements to answer vrai/faux, صحيح/خطأ: one row per statement, answer "true" or "false" only when printed, else "".
- transform: rows "given ---- answer" (أكمل حسب المثال, Transforme), or sentences or words to rewrite each with a dotted line (أحول, حول, Réécris): one row per item, its text without the dots, answer "" unless printed. example true when the first row is filled in as a model. A table whose header row holds the words to change and whose row below holds a model answer ("كما في المثال") is a transform: one row per word in reading order, the model first.
- operations: operations to set out and compute (ضع وأنجز, Pose et effectue): one row per operation, answer "".
- problem: a word problem: its statement in lines, one row per question, answer "".
- reorder: sentences or words the pupil numbers in order, one under the other: sentences as printed, in the printed order; correctOrder: the printed numbers (1 for the first printed) in the right order. Words printed together on one line (in parentheses, between dashes) with lines to write the sentence on are a short_answer instead: that line as printed in lines, answerLines = the lines printed.
- matching: two columns to link (صل, أربط, ألون ... بنفس اللون, Relie): left = the column read first, which on an Arabic paper is the one on the right, and right = the other column, each as printed, top to bottom; links: for each left item, the number (1 for the first) of the right item it goes with.
- table: a table to fill in: columns = its headers, cells = its rows, empty cells "".
- classify: words to sort into columns (Classe, صنف, أصنف): words = the words to sort as printed, in the printed order; columns = the column names in reading order; cells = every word placed in its column, row by row ("" where a column has no more words).
- figure, chart, label: a drawing on squared paper, a bar chart, a picture to name parts of. Use them only when the paper clearly has one; write the instruction and lines, and set check to "drawing" ("picture" for a picture): the teacher adds it.

Think briefly, only about the structure: where each question starts and ends, its type, its points and which printed lines belong to it. Never copy the paper's words or draft the JSON while thinking: write the words once, in the answer.`;

const LANGUAGE_NAMES = { fr: 'French', ar: 'Arabic' } as const;

/** The OpenRouter chat request: the instructions, then what the teacher gave. */
export function examPaperImportBody(model: string, request: ExamPaperImportRequest) {
  const files = request.files ?? [];
  const content: unknown[] = [{
    type: 'text',
    text: `The editor's paper is in ${LANGUAGE_NAMES[request.language]}.${files.length > 1 ? ` The ${files.length} files are the pages of one paper, in order.` : ''}`,
  }];
  files.forEach((file, index) => {
    const url = `data:${file.mediaType};base64,${file.data}`;
    content.push(file.mediaType === 'application/pdf'
      ? { type: 'file', file: { filename: `paper-${index + 1}.pdf`, file_data: url } }
      : { type: 'image_url', image_url: { url } });
  });
  if (request.text?.trim()) content.push({ type: 'text', text: request.text });
  return {
    model,
    messages: [
      // The instructions are the same for every paper: cached, a later read within
      // five minutes pays a tenth of their price (a first one pays a quarter more).
      { role: 'system', content: [{ type: 'text', text: EXAM_PAPER_IMPORT_INSTRUCTIONS, cache_control: { type: 'ephemeral' } }] },
      { role: 'user', content },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'exam_paper', strict: true, schema: EXAM_PAPER_IMPORT_SCHEMA } },
    reasoning: { effort: 'medium' },
    max_tokens: 16_000,
    // Only providers that keep no prompt, and that honour the schema. Anthropic
    // first, so reads land where the instructions are cached (each provider keeps
    // its own cache); another serves when it fails.
    provider: { order: ['anthropic'], data_collection: 'deny', require_parameters: true },
  };
}

// ---------------------------------------------------------------------------
// The answer, brought within the paper's limits
// ---------------------------------------------------------------------------

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const list = (value: unknown, max: number): unknown[] => (Array.isArray(value) ? value.slice(0, max) : []);
const words = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const texts = (value: unknown, max: number, each: number) => list(value, max).map((item) => words(item, each));
const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A line as compared with a row: without its dash or bullet, its dots or its spaces. */
const plain = (text: string) => text.replace(/^[\s_\-–•]+|[\s.…_]+$/gu, '').replace(/\s+/gu, ' ');
/** A transform row's given words: the bullet before them and the dotted line left for the answer are the editor's to print. */
const given = (text: string) => text.replace(/^[_\-–•]\s*/u, '').replace(/\s*(?:\.{3,}|_{3,}|…+)\s*$/u, '');
/** Numbers from 1 to `count`, each once: a printed order the model gave. */
const isOrder = (numbers: number[], count: number) =>
  numbers.length === count && new Set(numbers).size === count && numbers.every((value) => Number.isInteger(value) && value >= 1 && value <= count);
const identity = (count: number) => Array.from({ length: count }, (_, index) => index);

/** The question types that print rows: statements, items to rewrite, operations, a problem's questions. */
const ROWED: readonly ExamQuestionType[] = ['true_false', 'transform', 'operations', 'problem'];

/** The question types whose answer the editor prints from, so the model gives it and the teacher checks it. */
const ANSWERED: readonly ExamQuestionType[] = ['reorder', 'matching', 'classify', 'mark'];

type Body = Pick<ImportedQuestion, 'choices' | 'expected' | 'lines' | 'sentences' | 'pairs' | 'table' | 'example' | 'mark' | 'order'> & {
  /** Lines the type prints after the instruction, for the prompt. */
  printed: string[];
  /** Whether the answer could not be read whole: the question is to check. */
  doubt?: boolean;
};

const EMPTY: Body = {
  choices: [], expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false, mark: 'underline', order: [], printed: [],
};

/** A form's rows: a statement, an item to rewrite, an operation or a question, and its answer if printed. */
const rowsOf = (q: Record<string, unknown>) => list(q.rows, limits.pairs)
  .map((row) => ({ left: words(record(row).text, limits.pairText), right: words(record(row).answer, limits.pairText) }));
/** A table's headers and rows, within the paper's limits. */
const tableOf = (q: Record<string, unknown>) => ({
  columns: texts(q.columns, limits.tableColumns, limits.cell),
  rows: list(q.cells, limits.tableRows).map((row) => texts(row, limits.tableColumns, limits.cell)),
});

/** Each form's fields as the editor's question keeps them. */
function readBody(type: ExamQuestionType, q: Record<string, unknown>): Body {
  const lines = texts(q.lines, limits.tableRows * 2, limits.prompt).filter(Boolean);
  switch (type) {
    case 'short_answer':
    case 'writing': {
      // A line of dots alone is an answer line the model copied: it is counted, not printed as words.
      const dotted = lines.filter(onlyDots).length;
      const asked = Math.round(number(q.answerLines, 0));
      return { ...EMPTY, printed: lines.filter((line) => !onlyDots(line)), lines: clamp(dotted || asked, 0, limits.lines) };
    }
    case 'mcq':
      return {
        ...EMPTY,
        printed: lines,
        choices: list(q.choices, limits.choices)
          .map((choice) => ({ text: words(record(choice).text, limits.choiceText), correct: record(choice).correct === true }))
          .filter((choice) => choice.text),
      };
    case 'true_false':
      return {
        ...EMPTY,
        printed: lines,
        pairs: rowsOf(q).filter((row) => row.left).map((row) => ({ left: row.left, right: ['true', 'false'].includes(row.right) ? row.right : '' })),
      };
    case 'reorder': {
      const printed = texts(q.sentences, limits.sentences, limits.sentence).filter(Boolean);
      const correct = list(q.correctOrder, limits.sentences).map((value) => number(value, 0));
      // The editor keeps the sentences in the right order and prints them as the paper did.
      if (!isOrder(correct, printed.length)) return { ...EMPTY, sentences: printed, order: identity(printed.length), doubt: printed.length > 1 };
      return { ...EMPTY, sentences: correct.map((at) => printed[at - 1]), order: printed.map((_, at) => correct.indexOf(at + 1)) };
    }
    case 'matching': {
      const left = texts(q.left, limits.pairs, limits.pairText);
      const right = texts(q.right, limits.pairs, limits.pairText);
      const links = list(q.links, limits.pairs).map((value) => number(value, 0));
      const count = Math.max(left.length, right.length);
      if (left.length !== right.length || !isOrder(links, count)) {
        return { ...EMPTY, pairs: identity(count).map((at) => ({ left: left[at] ?? '', right: right[at] ?? '' })), order: identity(count), doubt: true };
      }
      // A row prints its own left item and the right item printed there: order[k] is the pair whose right side was printed k-th.
      return { ...EMPTY, pairs: left.map((item, at) => ({ left: item, right: right[links[at] - 1] })), order: right.map((_, at) => links.indexOf(at + 1)) };
    }
    case 'table':
      return { ...EMPTY, printed: lines, table: tableOf(q) };
    case 'transform': {
      const pairs = rowsOf(q).map((row) => ({ left: given(row.left), right: row.right })).filter((pair) => pair.left || pair.right);
      // A line repeating a row would print twice.
      const rows = new Set(pairs.map((pair) => plain(pair.left)).filter(Boolean));
      return { ...EMPTY, printed: lines.filter((line) => !rows.has(plain(line))), pairs, example: q.example === true };
    }
    case 'mark':
      return { ...EMPTY, printed: lines, mark: (EXAM_PAPER_MARK_VALUES as readonly string[]).includes(q.mark as string) ? q.mark as ExamPaperMark : 'underline' };
    case 'classify': {
      const table = tableOf(q);
      // The word list prints as the paper printed it: each word found in its column, once, as the editor lists them (column by column).
      const placed = table.columns.flatMap((_, column) => table.rows.map((row) => row[column] ?? '').filter(Boolean).map(plain));
      const used = new Set<number>();
      const order = texts(q.words, limits.order, limits.cell).filter(Boolean).map((word) => {
        const at = placed.findIndex((item, index) => !used.has(index) && item === plain(word));
        if (at >= 0) used.add(at);
        return at;
      });
      const whole = order.length === placed.length && order.every((at) => at >= 0);
      // The editor prints every word in a list above the columns: a line that only lists them would print them twice.
      const sorted = new Set(placed);
      const listsWords = (line: string) => {
        const items = line.split(/\s*[-–—,،;؛/|]\s*|\s{2,}/u).map(plain).filter(Boolean);
        return items.length > 1 && items.every((item) => sorted.has(item));
      };
      return { ...EMPTY, printed: lines.filter((line) => !listsWords(line)), table, order: whole ? order : [], doubt: !placed.length };
    }
    case 'operations':
    case 'problem':
      return { ...EMPTY, printed: lines, pairs: rowsOf(q).filter((row) => row.left).map((row) => ({ left: row.left, right: '' })) };
    default:
      return { ...EMPTY, printed: lines };
  }
}

/** An instruction to write (اكتب, Écris, Write): its options are to copy out, not to tick. */
const WRITE = /^\s*(?:\d+\s*[-.)]\s*)?(?:أ?كتب|اكتب|[ÉE]cri[st]|Write)(?=[\s:،,]|$)/iu;
/** An instruction to colour (ألون, لون, colorie, colour): a matching question answered so prints as a table. */
const COLOURING = /(?:^|[\s،,(])(?:أ|ن)?لون|colori|colou?r|colorea/iu;

/**
 * Items with no instruction above them, each its own small question
 * (« ما هو جمع : حديقة : ..... » then « ما هو مفرد : أوتار : ..... »): the
 * first prints as the bold underlined instruction, so the label of each one
 * after it (« ما هو مفرد : ») is underlined the same, as the paper has them.
 */
function itemLabels(prompt: string): { start: number; end: number }[] {
  const [first, ...rest] = prompt.split('\n');
  if (!GAP.test(first) || !LABEL.test(first)) return [];
  const runs: { start: number; end: number }[] = [];
  let at = first.length + 1;
  for (const line of rest) {
    const label = LABEL.exec(line);
    // Only a label followed by more words: a line that is all label is the item itself.
    if (label && line.slice(label[0].length).trim()) runs.push({ start: at, end: at + label[0].trimEnd().length });
    at += line.length + 1;
  }
  return runs;
}
/** A line's label: its words up to its first colon, the colon included. */
const LABEL = /^[^:\n.…]{2,40}?\s*:/u;

/** A line with nothing but dots: room to write, no words. */
const onlyDots = (line: string) => /^[\s._…-]*$/u.test(line) && GAP.test(line);
/** A run of dots, or of the ellipsis character, is the space a pupil writes in. */
const GAP = /\.{3,}|…/u;
/** Every line printed under the instruction holds its own space to write in. */
const answeredInLine = (q: Record<string, unknown>) => {
  const lines = texts(q.lines, limits.tableRows * 2, limits.prompt).filter((line) => line && !onlyDots(line));
  return lines.length > 0 && lines.every((line) => GAP.test(line));
};

function readQuestion(raw: unknown): ImportedQuestion {
  const given = record(raw);
  // Options under « write » are copied out, not ticked: they print as lines, with a line to write on.
  const q = given.type === 'mcq' && WRITE.test(words(given.instruction, limits.prompt))
    ? { ...given, lines: [...list(given.lines, limits.tableRows), ...list(given.choices, limits.choices).map((choice) => record(choice).text)], answerLines: 1 }
    : given;
  const named = (EXAM_QUESTION_TYPE_VALUES as readonly string[]).includes(q.type as string) ? q.type as ExamQuestionType : 'short_answer';
  // Short questions each followed by its own dots ("138 : ……") are answered on those dots: answer lines would print the space twice.
  const writes = q !== given;
  const type = writes ? 'short_answer' : named === 'short_answer' && answeredInLine(q) ? 'fill_blank' : named;
  const { printed: own, doubt, ...body } = readBody(type, q);
  // Sentences or rows given to a type that prints none stay on the paper, as lines under the instruction.
  const seen = new Set(own.map(plain));
  const stray = [
    ...(type === 'reorder' ? [] : texts(q.sentences, limits.sentences, limits.sentence)),
    ...(ROWED.includes(type) ? [] : rowsOf(q).map((row) => row.left)),
  ].filter((line) => line && !seen.has(plain(line)));
  const printed = [...own, ...stray];
  // The instruction is the prompt's first line, which prints bold; what the paper prints under it follows, a line each.
  const joined = [words(q.instruction, limits.prompt).replace(/\s*\n\s*/gu, ' '), ...printed].join('\n');
  // Braces mark words to underline or circle, and a blank's answer: anywhere else they are the paper's own, printed « ».
  const prompt = (type === 'mark' ? joined : joined.replace(/\{/gu, '«').replace(/\}/gu, '»')).slice(0, limits.prompt).trim();
  const reason = (EXAM_PAPER_REVIEW_VALUES as readonly string[]).includes(q.check as string) ? q.check as ExamPaperReview : null;
  return {
    type,
    prompt,
    // Coloured, not joined by a line: the two columns print in a table, as the paper has them.
    match: type === 'matching' && COLOURING.test(words(q.instruction, limits.prompt)) ? 'color' : 'line',
    underline: type === 'fill_blank' ? itemLabels(prompt) : [],
    // In half points, as the paper counts them; 0 when none is printed.
    points: clamp(Math.round(number(q.points, 0) * 2) / 2, 0, limits.points),
    ...body,
    // Why to check it: the model's reason, else an answer it gave or could not read whole; null when read as printed.
    review: reason ?? (doubt ? 'unclear' : ANSWERED.includes(type) ? 'answer' : null),
  };
}

/**
 * The model's answer as the builder takes it: unknown types read as short
 * answers, each form made the editor's question, texts and lists cut to the
 * paper's limits, points in half points, parts without a question left out,
 * and no more questions than a paper holds.
 */
export function readImportedPaper(raw: unknown): ExamPaperImport {
  const answer = record(raw);
  const reading = answer.readingText ? record(answer.readingText) : null;
  const body = reading ? words(reading.body, limits.textBody) : '';
  let room: number = limits.questions;
  const parts: ImportedPart[] = [];
  for (const rawPart of list(answer.parts, limits.parts)) {
    const part = record(rawPart);
    const questions = list(part.questions, room).map(readQuestion);
    if (!questions.length) continue;
    room -= questions.length;
    parts.push({ title: words(part.title, limits.partTitle), questions });
  }
  return {
    text: body ? { title: words(reading?.title, limits.textTitle), body } : null,
    parts,
  };
}
