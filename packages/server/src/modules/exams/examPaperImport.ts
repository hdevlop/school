import {
  roundPoints,
  EXAM_PAPER_LIMITS as limits,
  EXAM_PAPER_MARK_VALUES,
  EXAM_PAPER_REVIEW_VALUES,
  EXAM_PAPER_SHAPE_ALIGN_VALUES,
  EXAM_PAPER_SHAPE_MEASURE_VALUES,
  EXAM_PAPER_SHAPE_MEASURES,
  EXAM_PAPER_SHAPE_PIECE_VALUES,
  EXAM_PAPER_SHAPE_SIDE_VALUES,
  EXAM_PAPER_SHAPE_SIZE,
  EXAM_PAPER_SHAPE_VALUES,
  type ExamPaperReview,
  type ExamPaperShape,
  type ExamPaperShapeKind,
  type ExamPaperShapeMeasure,
  type ExamPaperShapePiece,
  EXAM_QUESTION_TYPE_VALUES,
  EXAM_PAPER_IMPORT_LIMITS,
  EXAM_PAPER_PICTURE_MARKS,
  examPaperPictureMark,
  type ExamPaperImport,
  type ExamPaperFigure,
  type ExamPaperImportRequest,
  type ExamPaperMark,
  type ExamQuestionType,
  type ImportedPart,
  type ImportedPicture,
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
const num = { type: 'number' } as const;
/**
 * The reasons to check the model may give: a picture cut from the page, a shape drawn in place of a figure
 * and a calculation missing its signs are the editor's to mark; `marked` is the teacher's own.
 */
const MODEL_REASONS = EXAM_PAPER_REVIEW_VALUES.filter((reason) => reason !== 'cropped' && reason !== 'shape' && reason !== 'signs' && reason !== 'missing' && reason !== 'marked');
const object = (properties: Record<string, unknown>) =>
  ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties }) as const;

/** How a question is laid out, when not as usual: its items 2 or 3 to a line, or answered on Seyès lines. */
const LAYOUTS = ['', 'two_per_line', 'three_per_line', 'seyes_lines'] as const;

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
  // "cropped" and "shape" are the builder's, once it cut a picture out or drew a shape: the model never gives them.
  check: { type: 'string', enum: ['', ...MODEL_REASONS] },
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
  draws: { type: 'boolean' },
  squared: { type: 'boolean' },
  shapes: strings,
  // One field for both: a second one makes the grammar too large (measured 2026-12-15).
  layout: { type: 'string', enum: [...LAYOUTS] },
  picture: {
    type: ['object', 'null'],
    additionalProperties: false,
    required: ['page', 'left', 'top', 'right', 'bottom'],
    properties: { page: { type: 'integer' }, left: num, top: num, right: num, bottom: num },
  },
  // Measures and pieces as lines of text: as objects, the grammar Anthropic's
  // strict output compiles grows past its limit (measured 2026-12-13).
  shape: {
    type: ['object', 'null'],
    additionalProperties: false,
    required: ['kind', 'measures', 'corners', 'pieces'],
    properties: { kind: { type: 'string', enum: [...EXAM_PAPER_SHAPE_VALUES] }, measures: strings, corners: str, pieces: strings },
  },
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

Copy the paper's words exactly, in its language; never translate or correct them. Leave out the school header (school, year, name and class lines, exam title lines), page numbers and closing wishes ("بالتوفيق", "Bon courage"). Ignore anything a pupil wrote by hand. In a Word file's text, a line of tab-separated cells is a table row, its cells in reading order, and [picture N] marks where the file's picture N is printed: the pictures follow the text, each after its mark.
An instruction printed twice, in French and in Arabic, is kept once, in the editor's paper language. A question goes on across pages: lines or calculations at the top of a page with no number of their own belong to the question before them.

readingText: the reading passage, if the paper has one (paragraphs to read, not questions), with its title if it has one; paragraphs separated by a line break. Else null.
parts: the paper's sections (I. Lecture, II. Grammaire, الفهم, التراكيب, ...), with their titles as printed. A paper without sections is one part with an empty title.

Each question has every field below; a field its type does not use is "", [], 0, false or null (mark "underline"). Every question has:
- instruction: the question's instruction alone, without its number and its points, on one line.
- points: the points printed ("(2ن)", "(2 pts)", "/2", "= 2ن"); 0 when the paper prints none.
- check: "" when the question is read as printed; else the one reason the teacher should check it: "picture" (a picture you could not copy, or a picture mark you could not place: never for a mark you copied), "drawing" (a drawing, figure or chart you could not copy), "unclear" (words you could not read for sure), "table" (a table you had to rebuild), "type" (you were unsure of the type), "answer" (you gave the answer), "mistake" (the paper itself has a mistake you copied as printed: a word missing, a wrong agreement or spelling, a lost or wrong sign; this reason comes before the others).
- lines: what the paper prints under the instruction, one item per printed line, in order (a sentence, a line of a text to complete, a heading such as "المقدمة :" or "Introduction :"). Never join lines, never put the instruction in them; [] when nothing is printed under it.
- picture: where the question's own picture is printed, one the pupil needs (a figure with its measures, a solid, a drawing or photo to look at), for the editor to cut it out of the page: page (1 for the first page or photo) and left, top, right, bottom, its edges in per cent of the page's width and height, its measures and letters included, the question's words left out; a question that points to a drawing (cette figure, ci-contre, الشكل, الشكل التالي) always has one unless it has a shape; null when it has none, and on a Word file. A figure given as shapes, a shape, a chart given as rows and a table have none.
- shape: the question's own figure when it is one of the editor's shapes, which the editor draws again in clean lines in place of a picture: kind square, rectangle, triangle, right_triangle, circle, parallelogram, trapezoid, rhombus, cube, cuboid (a box, pavé droit, متوازي المستطيلات, موشور قائم), cylinder, pyramid (square base), cone; or joined, a figure made of rectangles, squares, triangles or half circles side by side. measures: one item per measure printed on the figure, "name: text as printed" ("length: 12 m"), named: square side; rectangle length (across) and width (down); triangle base (bottom side), left, right, height; right_triangle base, height, hypotenuse; circle radius or diameter; parallelogram base, side, height; trapezoid base (long side), top, height, side; rhombus side, long_diagonal, short_diagonal; cube edge; cuboid length (across), width (depth), height; cylinder radius or diameter, height; pyramid base, height; cone radius, height. corners: its letters in order (a four-sided shape's from the top left going clockwise; a triangle's top, bottom left, bottom right; a circle's centre first), "" when it has none. pieces, for joined only (else []): one item per piece in order, "kind across down side align | measure across | measure down": kind rectangle (also for a square), triangle or half_circle; across and down its width and height as numbers in the figure's unit, also when not printed (a square's sides are equal, a piece is as long as the side it shares); side and align for every piece after the first: side top, bottom, left or right of the piece before it, align start (lined up with that piece's left or top end), center, or end (its right or bottom end), then "of" and that piece's number when it stands against another piece than the one before it; after each |, the measure printed along its width, then along its height, or nothing: "rectangle 12 5 | 12 m | 5 m", "triangle 12 4 top center | | 4 m", "half_circle 5 5 left center of 1 | |". null when the figure is none of these, or the question has none.
- layout: "two_per_line" or "three_per_line" when the paper prints its choices, statements, rows or sentences side by side, that many on one line, each still its own (a fill_blank's items printed side by side: each then a line of its own); "seyes_lines" when the pupil writes on Seyès handwriting lines (thin lines in fours between thicker ones, a margin line), printed or given as a picture, answerLines then counting their rows; else "".

Write { and } only around the words of a mark question; write the paper's own braces or quotation marks as « ».
A Word file's pictures: copy each mark [picture N] where its picture is printed, at the start of the field of what it goes with: a choice, a statement or row, a matching item, a line of lines; a picture alone there is its mark alone. Pictures side by side, each with its word, answer or line to write on, are items: each its own choice, row or matching item. A picture printed apart that the whole question is about (a figure, segments to measure, a scene, a picture to label) is a line of its own in lines, also when printed after the question's lines; one printed in the instruction's line stays at its end. Leave out the school's logo and the header's pictures, and a picture that is only lines to write on (layout tells them). A mark [picture] without a number is a picture you cannot see: copy it all the same.
Never answer the paper: correct is true only on an answer the paper marks, answer and a row's answer stay "" unless printed. Only reorder, matching, classify and mark carry their answer, since the editor prints them from it; the teacher checks it.

A question is everything from its number to the next number, the lines under a drawing included: never split it into two, except a numbered question with lettered sub-questions (أ، ب / a), b)), unless it is a problem (whose questions are its rows), is one question per sub-question, in order: the first has the numbered question's words as its instruction and its own words, letter included, as its first line, the others their own words, letter included, as instruction; the numbered question's points are shared between them unless each prints its own.

Types, and the fields each uses besides those:
- fill_blank: sentences or a text with gaps, each gap written "....."; a box to write a punctuation mark or sign in (مربع, case) written "□". Short questions each with its own wording and a dotted answer ("ما هو جمع : حديقة : .....", "30 : .....") are lines of one fill_blank, each kept word for word with its dots. Conversions, and other lines with a unit after their gap, are fill_blank lines as printed, every operation sign (+, -, x, :) kept where it stands: "8,24 km + 3,17 dam = ..... m".
- short_answer: a question answered on lines; answerLines = the answer lines printed (2 when not clear). writing: a written production; answerLines = the lines asked (8 when not clear). - mark: words to underline or circle (Souligne, Entoure, ضع خطا تحت, ضع دائرة حول): the sentences in lines, each word the pupil must mark between braces (choose them from the instruction), "Karim {marche} vite."; mark = underline or circle.
- mcq: answers to choose (a), b), ☐ boxes, "o" bullets) in choices; a sentence the answers complete goes in lines. Options listed with dashes under an instruction to write (اكتب, Écris) beside a dotted line are not an mcq: short_answer, the options in lines without the dots, answerLines 1.
- true_false: statements to answer vrai/faux, صحيح/خطأ: one row per statement, answer "true" or "false" only when printed, else "".
- transform: rows "given ---- answer" (أكمل حسب المثال, Transforme), or sentences or words to rewrite each with a dotted line (أحول, حول, Réécris; never conversions of units): one row per item, its text without the dots, answer "" unless printed. example true when the first row is filled in as a model. A table whose header row holds the words to change and whose row below holds a model answer ("كما في المثال") is a transform: one row per word in reading order, the model first.
- operations: operations to set out and compute (ضع وأنجز, Pose et effectue), or calculations to work out (أحسب, Calcule): one row per operation or calculation as printed, without its "=" and dots, a fraction written a/b ("[7/3 - 5/6] x 3/8"), answer "".
- problem: a word problem (مسألة, Problème): its statement in lines, one row per question asked (أ، ب / a), b) included), answer "".
- reorder: sentences or words the pupil numbers in order, one under the other: sentences as printed, in the printed order; correctOrder: the printed numbers (1 for the first printed) in the right order. Words printed together on one line (in parentheses, between dashes) with lines to write the sentence on are a short_answer instead: that line as printed in lines, answerLines = the lines printed.
- matching: two columns to link (صل, أربط, ألون ... بنفس اللون, Relie): left = the column read first, which on an Arabic paper is the one on the right, and right = the other column, each as printed, top to bottom; links: for each left item, the number (1 for the first) of the right item it goes with.
- table: a table to fill in: columns = its headers, cells = its rows, empty cells "".
- classify: words to sort into columns (Classe, صنف, أصنف): words = the words to sort as printed, in the printed order; columns = the column names in reading order; cells = every word placed in its column, row by row ("" where a column has no more words).
- figure: a drawing the pupil makes or completes (Trace, Construis, Reproduis, أرسم, أنشئ): squared true on squared paper, false in a plain box; shapes: what the paper gives the pupil to draw from (a segment, points, half a figure), never what the pupil draws, one shape per item as letters and their places on the squares counted from the top left (x 1 to 34, y 1 to 18): a segment [EF] "E 2,9 F 10,9", a closed rectangle "A 2,2 B 10,2 C 10,6 D 2,6 A", a point without a letter "_ 5,5". Drawings printed side by side are one figure, each in its own half (x 2 to 14, then 20 to 32). Check "drawing" when you could not give what is printed.
- chart: a bar chart: one row per bar, its label and its value (as printed, or read on the chart); draws true when the pupil draws the chart from the values (أمثل ... بالأعمدة, Représente), false when the paper prints the chart to read. The editor prints the values and the chart from the rows: never copy them in lines.
- label: a picture whose numbered parts the pupil names, given as picture.

Think briefly, only about the structure: where each question starts and ends, its type, its points and which printed lines belong to it. Never copy the paper's words or draft the JSON while thinking: write the words once, in the answer.`;

const LANGUAGE_NAMES = { fr: 'French', ar: 'Arabic' } as const;

/**
 * Said again beside a Word file's pictures: told only in the instructions,
 * the model left every mark of a paper out on one read of two (measured
 * 2026-12-15).
 */
const PICTURES_FOLLOW = 'The file\'s pictures follow, each after its mark. Copy every mark into the field of what it goes with, as the instructions say, for the editor to print the picture there.';

/**
 * Said beside a paper's own text: an exercise's number is not its questions'.
 * The model once made one question of « Exercice 1 » and the two numbered
 * under it, their words mixed (2026-12-27). It also stopped at the end of the
 * French exercises on some readings, the Arabic ones after them left out.
 */
const WRITING_NOTE = 'Read the text to its end: Arabic exercises after French ones are other exercises of the paper, not their translation, unless they ask the same thing. An exercise with a number and a title ("Exercice 1 : ...", "التمرين 1 : ...") is not one question when instructions numbered 1., 2. stand under it: each of those is a question of its own, with its own type, lines and share of the points. Numbered lines under a single instruction ("Complète :", then 1., 2.) are the lines of that one question.';

/** The OpenRouter chat request: the instructions, then what the teacher gave. */
export function examPaperImportBody(model: string, request: ExamPaperImportRequest) {
  const files = request.files ?? [];
  const content: unknown[] = [{
    type: 'text',
    text: `The editor's paper is in ${LANGUAGE_NAMES[request.language]}.${files.length > 1 ? ` The ${files.length} files are the pages of one paper, in order.` : ''}${request.text?.trim() ? `\n${WRITING_NOTE}` : ''}`,
  }];
  files.forEach((file, index) => {
    const url = `data:${file.mediaType};base64,${file.data}`;
    content.push(file.mediaType === 'application/pdf'
      ? { type: 'file', file: { filename: `paper-${index + 1}.pdf`, file_data: url } }
      : { type: 'image_url', image_url: { url } });
  });
  if (request.text?.trim()) content.push({ type: 'text', text: request.text });
  // A Word file's pictures, each after its mark: the model sees what each shows, to put its mark with the right item.
  const pictures = (request.pictures ?? []).slice(0, EXAM_PAPER_IMPORT_LIMITS.pictures);
  if (pictures.length) content.push({ type: 'text', text: PICTURES_FOLLOW });
  pictures.forEach((picture, index) => {
    content.push({ type: 'text', text: examPaperPictureMark(index + 1) });
    content.push({ type: 'image_url', image_url: { url: `data:${picture.mediaType};base64,${picture.data}` } });
  });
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
    // Only zero-retention endpoints (`zdr`), that collect nothing and honour the
    // schema. When none can serve, OpenRouter refuses (404, "No endpoints found
    // matching your data policy") instead of sending the paper elsewhere.
    // Anthropic's own endpoint is not zero-retention on OpenRouter; for Claude
    // Haiku 5.5 Google Vertex and Amazon Bedrock are (checked 2026-12-13 at
    // openrouter.ai/api/v1/endpoints/zdr). Vertex first, so reads land where the
    // instructions are cached (each provider keeps its own cache).
    provider: { order: ['google-vertex'], data_collection: 'deny', zdr: true, require_parameters: true },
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

/** A picture mark with the spaces around it on its line. */
const MARK_AROUND = new RegExp(String.raw`[^\S\n]*${EXAM_PAPER_PICTURE_MARKS.source}[^\S\n]*`, 'giu');
/**
 * A text without its picture marks, and the Word file's pictures they name in
 * order: a mark without a number, or past the pictures sent, names none. A
 * line that held only marks goes.
 */
export function unmarked(value: unknown): { text: string; pictures: number[] } {
  if (typeof value !== 'string' || !value.includes('[')) return { text: typeof value === 'string' ? value : '', pictures: [] };
  const pictures: number[] = [];
  const lines = value.split('\n').flatMap((line) => {
    const text = line.replace(MARK_AROUND, (_, number: string) => {
      const at = Number(number);
      if (Number.isInteger(at) && at >= 1 && at <= EXAM_PAPER_IMPORT_LIMITS.pictures) pictures.push(at);
      return ' ';
    });
    if (text === line) return [line];
    return text.trim() ? [text.trim()] : [];
  });
  return { text: lines.join('\n'), pictures };
}
/** How many picture marks the model wrote anywhere in a question. */
const marksIn = (value: unknown) => JSON.stringify(value ?? null).match(EXAM_PAPER_PICTURE_MARKS)?.length ?? 0;
/** An item's words and the picture printed with it (its first mark). */
const pictured = (value: unknown, max: number) => {
  const { text, pictures } = unmarked(value);
  return { text: words(text, max), picture: pictures[0] };
};
type Pictured = ReturnType<typeof pictured>;
/** Every text of a value without its picture marks. */
const bare = (value: unknown): unknown => {
  if (typeof value === 'string') return unmarked(value).text;
  if (Array.isArray(value)) return value.map(bare);
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, bare(inner)])) : value;
};
/** The fields a picture mark places a picture in: an item's, a row's, a line's. A mark anywhere else goes. */
const PLACED = new Set(['instruction', 'lines', 'choices', 'rows', 'left', 'right']);
/**
 * Whether a question's items may go side by side. A mark question's items
 * are its lines as printed, several to a line, and a fill-in's line holding
 * two blanks or more is several items: set side by side, two such lines
 * would share one row.
 */
const sideBySide = (type: ExamQuestionType, lines: string[]) =>
  type !== 'mark' && (type !== 'fill_blank' || lines.every((line) => (line.match(/\.{3,}|…+/gu)?.length ?? 0) <= 1));
/** The question types answered on lines, which may be Seyès lines. */
const RULED: readonly ExamQuestionType[] = ['short_answer', 'writing', 'label'];

/** The question types that print rows: statements, items to rewrite, operations, a problem's questions, a chart's bars. */
const ROWED: readonly ExamQuestionType[] = ['true_false', 'transform', 'operations', 'problem', 'chart'];

/** The question types whose answer the editor prints from, so the model gives it and the teacher checks it. */
const ANSWERED: readonly ExamQuestionType[] = ['reorder', 'matching', 'classify', 'mark'];

type Body = Pick<ImportedQuestion, 'choices' | 'expected' | 'lines' | 'sentences' | 'pairs' | 'table' | 'example' | 'mark' | 'order' | 'figure'> & {
  /** Lines the type prints after the instruction, for the prompt. */
  printed: string[];
  /** Whether the answer could not be read whole: the question is to check. */
  doubt?: boolean;
};

const EMPTY: Body = {
  choices: [], expected: '', lines: 0, sentences: [], pairs: [], table: { columns: [], rows: [] }, example: false, mark: 'underline', order: [], figure: null, printed: [],
};

/** A form's rows: a statement, an item to rewrite, an operation or a question, its answer if printed, and the picture printed with it. */
const rowsOf = (q: Record<string, unknown>) => list(q.rows, limits.pairs).map((row) => {
  const { text, picture } = pictured(record(row).text, limits.pairText);
  return { left: text, right: words(unmarked(record(row).answer).text, limits.pairText), ...(picture ? { leftPicture: picture } : {}) };
});
/** A row as a type that prints no picture with it keeps it. */
const unpictured = ({ left, right }: { left: string; right: string }) => ({ left, right });
/** A table's headers and rows, within the paper's limits. */
const tableOf = (q: Record<string, unknown>) => ({
  columns: texts(q.columns, limits.tableColumns, limits.cell),
  rows: list(q.cells, limits.tableRows).map((row) => texts(row, limits.tableColumns, limits.cell)),
});

/** A row's own bullet or letter ("*", "•", "- ", "a)", "أ-"): never a minus sign before a number. */
const ROW_LEAD = /^(?:[*•]\s*|[-–]\s+|(?:[a-h]|[أبجدهوزح])\s*[-–).]\s*)/u;

/** A place on a figure's squares: "3,7" or "3.5,7". */
const PLACE = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/gu;

/**
 * A figure's frame with the shapes the paper gives, one per line: squared
 * paper unless the model said a plain box, as wide and as tall as the
 * editor's own (32 by 10 squares) or more when a shape reaches past them.
 */
function figureOf(q: Record<string, unknown>): ExamPaperFigure {
  const shapes = texts(q.shapes, limits.labels * 2, limits.pairText).filter(Boolean).join('\n').slice(0, limits.shapes);
  let right = 0;
  let low = 0;
  for (const place of shapes.matchAll(PLACE)) {
    right = Math.max(right, Number(place[1]));
    low = Math.max(low, Number(place[2]));
  }
  return {
    grid: q.squared !== false,
    columns: clamp(Math.ceil(Math.max(32, right + 2)), 1, limits.figureColumns),
    rows: clamp(Math.ceil(Math.max(10, low + 2)), 1, limits.figureRows),
    axis: null,
    shapes,
  };
}

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);

/** A number as a paper prints it: "3,5" or "3.5". */
const decimal = (text: string | undefined) => Number((text ?? '').replace(',', '.'));

/**
 * A joined shape's piece from its line, "rectangle 12 5 top end | 12 m | 5 m":
 * a size it can be drawn at (a square's missing side taken from the other),
 * and where it stands against the piece before it, or against the one "of 1"
 * names (`index` is its own place, counted from 0: only an earlier piece).
 */
export function pieceOf(line: string, index = 0): ExamPaperShapePiece | null {
  const [whole = '', acrossLabel = '', downLabel = ''] = line.split('|').map((part) => part.trim());
  const of = /\bof\s+(\d+)\b/u.exec(whole);
  const head = whole.replace(/\bof\s+\d+\b/u, ' ');
  const [kind, ...rest] = head.split(/\s+/u);
  const to = of ? Number(of[1]) - 1 : -1;
  const numbers = rest.filter((word) => /^\d+(?:[.,]\d+)?$/u.test(word)).map(decimal);
  const size = (value: number | undefined) => clamp(Number.isFinite(value) ? value as number : 0, 0, limits.shapePieceMax);
  const across = size(numbers[0]) || size(numbers[1]);
  const down = size(numbers[1]) || across;
  if (!across) return null;
  const side = rest.find((word) => isOneOf(EXAM_PAPER_SHAPE_SIDE_VALUES, word));
  const align = rest.find((word) => isOneOf(EXAM_PAPER_SHAPE_ALIGN_VALUES, word));
  return {
    kind: isOneOf(EXAM_PAPER_SHAPE_PIECE_VALUES, kind) ? kind : 'rectangle',
    across,
    down,
    acrossLabel: acrossLabel.slice(0, limits.shapeMeasure),
    downLabel: downLabel.slice(0, limits.shapeMeasure),
    side: isOneOf(EXAM_PAPER_SHAPE_SIDE_VALUES, side) ? side : 'top',
    align: isOneOf(EXAM_PAPER_SHAPE_ALIGN_VALUES, align) ? align : 'center',
    ...(to >= 0 && to < index - 1 ? { to } : {}),
  };
}

/**
 * The bank shape the model recognised, with the measures its kind prints
 * (the first of each name), its letters alone, and at least one piece when
 * it is joined; null when it gave none the editor draws.
 */
function shapeOf(value: unknown): ExamPaperShape | null {
  const shape = record(value);
  if (!isOneOf(EXAM_PAPER_SHAPE_VALUES, shape.kind)) return null;
  const kind: ExamPaperShapeKind = shape.kind;
  const named: readonly ExamPaperShapeMeasure[] = EXAM_PAPER_SHAPE_MEASURES[kind];
  const measures: ExamPaperShape['measures'] = {};
  for (const line of texts(shape.measures, EXAM_PAPER_SHAPE_MEASURE_VALUES.length * 2, limits.shapeMeasure * 2)) {
    const [, name, typed] = /^([a-z_]+)\s*[:=]\s*(.+)$/u.exec(line) ?? [];
    if (isOneOf(named, name) && typed && !measures[name]) measures[name] = typed.trim().slice(0, limits.shapeMeasure);
  }
  const pieces = kind === 'joined'
    ? texts(shape.pieces, limits.shapePieces, limits.shapeMeasure * 4).map((line, index) => pieceOf(line, index)).filter((piece): piece is ExamPaperShapePiece => piece !== null)
    : [];
  if (kind === 'joined' && !pieces.length) return null;
  const corners = words(shape.corners, limits.shapeCorners * 4).replace(/[^\p{L}'’]/gu, '').slice(0, limits.shapeCorners);
  return { kind, measures, corners, pieces, size: EXAM_PAPER_SHAPE_SIZE };
}

/** Where the model placed a question's picture, or null when it gave none or no box a picture fits in. */
function pictureOf(value: unknown): ImportedPicture | null {
  const box = record(value);
  const page = number(box.page, 0);
  const edge = (key: string) => clamp(number(box[key], 0), 0, 100);
  const picture = { page, left: edge('left'), top: edge('top'), right: edge('right'), bottom: edge('bottom') };
  // A box narrower or lower than 2% of the page holds no picture.
  const fits = Number.isInteger(page) && page >= 1 && picture.right - picture.left >= 2 && picture.bottom - picture.top >= 2;
  return fits ? picture : null;
}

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
          .map((choice) => {
            const { text, picture } = pictured(record(choice).text, limits.choiceText);
            return { text, correct: record(choice).correct === true, ...(picture ? { picture } : {}) };
          })
          // A picture alone is an answer to choose.
          .filter((choice) => choice.text || choice.picture),
      };
    case 'true_false':
      return {
        ...EMPTY,
        printed: lines,
        pairs: rowsOf(q).filter((row) => row.left || row.leftPicture).map((row) => ({ ...row, right: ['true', 'false'].includes(row.right) ? row.right : '' })),
      };
    case 'reorder': {
      const printed = texts(q.sentences, limits.sentences, limits.sentence).filter(Boolean);
      const correct = list(q.correctOrder, limits.sentences).map((value) => number(value, 0));
      // The editor keeps the sentences in the right order and prints them as the paper did.
      if (!isOrder(correct, printed.length)) return { ...EMPTY, sentences: printed, order: identity(printed.length), doubt: printed.length > 1 };
      return { ...EMPTY, sentences: correct.map((at) => printed[at - 1]), order: printed.map((_, at) => correct.indexOf(at + 1)) };
    }
    case 'matching': {
      const left = list(q.left, limits.pairs).map((item) => pictured(item, limits.pairText));
      const right = list(q.right, limits.pairs).map((item) => pictured(item, limits.pairText));
      const links = list(q.links, limits.pairs).map((value) => number(value, 0));
      const count = Math.max(left.length, right.length);
      // Each side's picture goes with its words.
      const pair = (one?: Pictured, other?: Pictured) => ({
        left: one?.text ?? '',
        right: other?.text ?? '',
        ...(one?.picture ? { leftPicture: one.picture } : {}),
        ...(other?.picture ? { rightPicture: other.picture } : {}),
      });
      if (left.length !== right.length || !isOrder(links, count)) {
        return { ...EMPTY, pairs: identity(count).map((at) => pair(left[at], right[at])), order: identity(count), doubt: true };
      }
      // A row prints its own left item and the right item printed there: order[k] is the pair whose right side was printed k-th.
      return { ...EMPTY, pairs: left.map((item, at) => pair(item, right[links[at] - 1])), order: right.map((_, at) => links.indexOf(at + 1)) };
    }
    case 'table':
      return { ...EMPTY, printed: lines, table: tableOf(q) };
    case 'transform': {
      const pairs = rowsOf(q).map((row) => ({ ...row, left: given(row.left) })).filter((pair) => pair.left || pair.right || pair.leftPicture);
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
      // A problem's questions print lettered by the editor: a bullet or a letter before one ("* مبلغ التخفيض", "أ-أحسب", "b)") is the paper's own.
      return { ...EMPTY, printed: lines, pairs: rowsOf(q).map((row) => ({ left: row.left.replace(ROW_LEAD, ''), right: '' })).filter((row) => row.left) };
    case 'chart': {
      // A bar and its value, as printed or read on the chart: the editor draws the chart, or prints the values to draw it from.
      const pairs = rowsOf(q).filter((row) => row.left).map(unpictured);
      // A line listing the bars' labels (the paper's table of values) would print them twice.
      const labels = new Set(pairs.map((pair) => plain(pair.left)));
      const listsBars = (line: string) => line.split(/\s*[|،,;؛\t]\s*|\s{2,}/u).map(plain).filter((item) => labels.has(item)).length > 1;
      return { ...EMPTY, printed: lines.filter((line) => !listsBars(line)), pairs };
    }
    case 'figure':
      return { ...EMPTY, printed: lines, figure: figureOf(q) };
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
/** A label waiting for its answer on the same line ("30 :", "Les diviseurs communs :"). */
const WAITS = /[:：]\s*$/u;
/** Two labels or more, each ending in a colon with nothing after it: each is answered on its own line, its dots dropped by the model. */
const dotsAfterLabels = (q: Record<string, unknown>) => {
  const lines = texts(q.lines, limits.tableRows * 2, limits.prompt).filter((line) => line && !onlyDots(line));
  return lines.length > 1 && lines.every((line) => WAITS.test(line)) ? lines.map((line) => `${line.trimEnd()} .....`) : null;
};

/**
 * A measure followed by another number with no sign between them, before an
 * « = »: « 8,24km 3,17dam = ….. m », where the scan's « + » was lost. A
 * unit is asked for, so « 12 600 » (a space between thousands) is not one.
 * A measure written in two units (« 3 m 25 cm = ….. cm ») reads the same
 * and is flagged too: the teacher compares it with the paper once.
 */
const SIGNLESS = /\d\s*\p{L}{1,4}[²³]?\s+\d/u;
export const lostSigns = (lines: string[]) => lines.some((text) => text.split('\n').some((line) => {
  const sum = line.split('=')[0];
  return line.includes('=') && SIGNLESS.test(sum);
}));

function readQuestion(raw: unknown): ImportedQuestion {
  const marked = record(raw);
  // A Word file's picture goes with an item, a row or a line: its mark anywhere else goes, and the question is to check.
  const given = Object.fromEntries(Object.entries(marked).map(([key, value]) => [key, PLACED.has(key) ? value : bare(value)]));
  // Options under « write » are copied out, not ticked: they print as lines, with a line to write on.
  let q = given.type === 'mcq' && WRITE.test(words(given.instruction, limits.prompt))
    ? { ...given, lines: [...list(given.lines, limits.tableRows), ...list(given.choices, limits.choices).map((choice) => record(choice).text)], answerLines: 1 }
    : given;
  const named = (EXAM_QUESTION_TYPE_VALUES as readonly string[]).includes(given.type as string) ? given.type as ExamQuestionType : 'short_answer';
  const writes = q !== given;
  // Labels each waiting for an answer ("30 :", "15 :") get back the dots they are answered on.
  const labelled = !writes && named === 'short_answer' ? dotsAfterLabels(q) : null;
  if (labelled) q = { ...q, lines: labelled };
  // Short questions each followed by its own dots ("138 : ……") are answered on those dots: answer lines would print the space twice.
  const type = writes ? 'short_answer' : named === 'short_answer' && answeredInLine(q) ? 'fill_blank' : named;
  const { printed: read, doubt, ...body } = readBody(type, q);
  // Sentences or rows given to a type that prints none stay on the paper, as lines under the instruction.
  const seen = new Set(read.map(plain));
  const stray = [
    ...(type === 'reorder' ? [] : texts(q.sentences, limits.sentences, limits.sentence)),
    ...(ROWED.includes(type) ? [] : rowsOf(q).map((row) => row.left)),
  ].filter((line) => line && !seen.has(plain(line)));
  const printed = [...read, ...stray];
  // The instruction is the prompt's first line, which prints bold; what the paper prints under it follows, a line each.
  // A picture alone on its line is the question's own; one with words is that line's (the instruction's at its end).
  const own: number[] = [];
  const placed = [unmarked(words(q.instruction, limits.prompt).replace(/\s*\n\s*/gu, ' ')), ...printed.map(unmarked)].flatMap((line, index) => {
    if (!line.text.trim()) own.push(...line.pictures);
    if (index > 0 && !line.text.trim()) return [];
    return [{ text: line.text, picture: line.text.trim() ? line.pictures[0] ?? 0 : 0 }];
  });
  const joined = placed.map((line) => line.text).join('\n');
  // Braces mark words to underline or circle, and a blank's answer: anywhere else they are the paper's own, printed « ».
  const whole = (type === 'mark' ? joined : joined.replace(/\{/gu, '«').replace(/\}/gu, '»')).slice(0, limits.prompt);
  const prompt = whole.trim();
  // The lines the prompt kept, from its first (an empty instruction goes with the trimming), each with its picture.
  const dropped = whole.slice(0, whole.length - whole.trimStart().length).split('\n').length - 1;
  const linePictures = placed.slice(dropped, dropped + prompt.split('\n').length).map((line) => line.picture).slice(0, limits.linePictures);
  while (linePictures.length && !linePictures[linePictures.length - 1]) linePictures.pop();
  const reason = (MODEL_REASONS as readonly string[]).includes(q.check as string) ? q.check as ExamPaperReview : null;
  // A figure the editor draws again from its bank: no picture to cut, and the teacher compares it with the paper.
  const shape = shapeOf(q.shape);
  // Every picture the model marked found its place: a picture with a shape is drawn by it.
  const kept = own.length + linePictures.filter(Boolean).length
    + body.choices.filter((choice) => choice.picture).length
    + body.pairs.reduce((sum, pair) => sum + (pair.leftPicture ? 1 : 0) + (pair.rightPicture ? 1 : 0), 0);
  const marks = marksIn(marked);
  const lostPicture = marks > kept;
  // « picture » on a question whose every mark found its place is the model's habit, not a picture missing (seen 2026-12-15).
  const why = reason === 'picture' && marks > 0 && !lostPicture ? null : reason;
  const perLine = !sideBySide(type, printed) ? 0 : q.layout === 'two_per_line' ? 2 : q.layout === 'three_per_line' ? 3 : 0;
  return {
    type,
    prompt,
    // Coloured, not joined by a line: the two columns print in a table, as the paper has them.
    match: type === 'matching' && COLOURING.test(words(q.instruction, limits.prompt)) ? 'color' : 'line',
    underline: type === 'fill_blank' ? itemLabels(prompt) : [],
    // In quarter points, as the paper counts them; 0 when none is printed.
    points: clamp(roundPoints(number(q.points, 0)), 0, limits.points),
    ...body,
    chart: type === 'chart' && q.draws === true ? 'draw' : 'read',
    picture: shape ? null : pictureOf(q.picture),
    shape,
    // Why to check it: the model's reason, else an answer it gave or could not read whole, else a picture it could not place, else a shape it drew; null when read as printed.
    review: why ?? (doubt ? 'unclear' : lostSigns([prompt, ...rowsOf(q).map((row) => row.left)]) ? 'signs' : lostPicture ? 'picture' : ANSWERED.includes(type) ? 'answer' : shape ? 'shape' : null),
    ...(linePictures.length ? { linePictures } : {}),
    ...(own.length && !shape ? { pictures: own } : {}),
    ...(perLine ? { perLine } : {}),
    ...(q.layout === 'seyes_lines' && RULED.includes(type) ? { ruling: 'seyes' as const } : {}),
  };
}

/** Words as compared with a Word file's line: their letters and digits alone, without the number or letter before them (« 4- », « b) »). */
const letters = (text: string) => text.replace(/^\s*(?:\d+|[a-h]|[أبجدهوزح])\s*[-–.)]\s*/u, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

/**
 * The pictures a Word file prints beside words, by those words: a line, or a
 * table's cell, holding words and one mark. Words found twice so name none.
 */
function marksByWords(text: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const cell of text.split(/[\n\t]/u)) {
    const { text: words, pictures } = unmarked(cell);
    const key = letters(words);
    // Two letters at least: a lone letter or digit names too much.
    if (pictures.length !== 1 || key.length < 2) continue;
    found.set(key, found.has(key) ? 0 : pictures[0]);
  }
  return found;
}

/** The Word file's pictures a question holds. */
const picturesOf = (question: ImportedQuestion) => [
  ...question.choices.map((choice) => choice.picture),
  ...question.pairs.flatMap((pair) => [pair.leftPicture, pair.rightPicture]),
  ...question.linePictures ?? [],
  ...question.pictures ?? [],
].filter((ref): ref is number => Boolean(ref));

/**
 * Pictures the model left out, put back from the Word file's text: words it
 * copied into a line, a choice, a statement, a row or a matching item, which
 * the file prints with a picture, get that picture, when the paper holds it
 * nowhere else. A question given one is no longer to check for a picture.
 */
export function withWordMarks(paper: ExamPaperImport, text: string | undefined): ExamPaperImport {
  const found = text ? marksByWords(text) : new Map<string, number>();
  if (!found.size) return paper;
  const used = new Set(paper.parts.flatMap((part) => part.questions.flatMap(picturesOf)));
  const take = (words: string) => {
    const key = letters(words);
    const ref = key.length < 2 ? undefined : found.get(key);
    if (!ref || used.has(ref)) return undefined;
    used.add(ref);
    return ref;
  };
  const recovered = (question: ImportedQuestion): ImportedQuestion => {
    let placed = 0;
    const counted = (ref: number | undefined) => { if (ref) placed += 1; return ref; };
    const lines = question.prompt.split('\n').slice(0, limits.linePictures);
    const linePictures = lines.map((line, at) => question.linePictures?.[at] || counted(take(line)) || 0);
    while (linePictures.length && !linePictures[linePictures.length - 1]) linePictures.pop();
    const choices = question.type === 'mcq'
      ? question.choices.map((choice) => {
        const picture = choice.picture ?? counted(take(choice.text));
        return picture ? { ...choice, picture } : choice;
      })
      : question.choices;
    const rowed = ['true_false', 'transform', 'matching'].includes(question.type);
    const pairs = rowed
      ? question.pairs.map((pair) => {
        const leftPicture = pair.leftPicture ?? counted(take(pair.left));
        const rightPicture = question.type === 'matching' ? pair.rightPicture ?? counted(take(pair.right)) : pair.rightPicture;
        return { ...pair, ...(leftPicture ? { leftPicture } : {}), ...(rightPicture ? { rightPicture } : {}) };
      })
      : question.pairs;
    if (!placed) return question;
    const review = question.review === 'picture' ? (ANSWERED.includes(question.type) ? 'answer' : question.shape ? 'shape' : null) : question.review;
    return { ...question, choices, pairs, ...(linePictures.length ? { linePictures } : {}), review };
  };
  return { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map(recovered) })) };
}

/**
 * The model's answer as the builder takes it: unknown types read as short
 * answers, each form made the editor's question, texts and lists cut to the
 * paper's limits, points in quarter points, parts without a question left out,
 * and no more questions than a paper holds. `text`, a Word file's, gives
 * back the pictures the model left beside words (withWordMarks).
 */
/** A sub-question's letter at the start of a line: « a) », « b- », « ب) », « ج. » and the space after it. */
const SUB_LETTER = /^\s*([a-h]|[أابجدوزح]|هـ)\s*[)\-.–]\s*/u;
const SUB_LETTERS: readonly (readonly string[])[] = [['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح']];

/** The place of a line's letter in its alphabet (« ب) » is 1), or -1 for a line without one. */
function subLetter(line: string): { index: number; alphabet: number; length: number } | null {
  const found = SUB_LETTER.exec(line);
  if (!found) return null;
  const letter = found[1].toLowerCase() === 'ا' ? 'أ' : found[1].toLowerCase();
  for (const [alphabet, letters] of SUB_LETTERS.entries()) {
    const index = letters.indexOf(letter);
    if (index >= 0) return { index, alphabet, length: found[0].length };
  }
  return null;
}

/** The question with the first `cut` characters of its prompt taken away: its underlined runs and line pictures follow. */
function withoutPromptStart(question: ImportedQuestion, cut: number, lines: number): ImportedQuestion {
  const underline = question.underline
    .map((run) => ({ start: run.start - cut, end: run.end - cut }))
    .filter((run) => run.end > 0)
    .map((run) => ({ start: Math.max(0, run.start), end: run.end }));
  const linePictures = question.linePictures?.slice(lines);
  return {
    ...question,
    prompt: question.prompt.slice(cut),
    underline,
    ...(linePictures ? { linePictures } : {}),
  };
}

/**
 * A numbered question with lettered sub-questions, read as the model is told
 * (the first: the numbered question's words, then « a) … » as its first line;
 * the next: « b) … », « c) … »), as a head and its sub-questions: the head
 * keeps the instruction and the picture the whole question is about, and no
 * points of its own; each sub-question its own words without their letter,
 * its type, answer and points. Only a run of two letters or more in order
 * (a then b, أ then ب) is one: a lone « a) » stays as it is.
 */
export function withSubQuestions(questions: ImportedQuestion[]): ImportedQuestion[] {
  const result: ImportedQuestion[] = [];
  for (let at = 0; at < questions.length; at++) {
    const first = questions[at];
    const [instruction, opening = '', ...rest] = first.prompt.split('\n');
    const head = subLetter(opening);
    if (!instruction.trim() || !head || head.index !== 0) { result.push(first); continue; }
    // The questions after it starting with the next letters, in order.
    let end = at;
    while (end + 1 < questions.length) {
      const next = subLetter(questions[end + 1].prompt.split('\n')[0] ?? '');
      if (!next || next.alphabet !== head.alphabet || next.index !== end + 1 - at) break;
      end += 1;
    }
    if (end === at) { result.push(first); continue; }
    // The picture the whole question is about stays with the head, unless the first is a picture to label.
    const keepsPicture = first.type === 'label';
    const instructionPicture = first.linePictures?.[0];
    result.push({
      type: 'short_answer', prompt: instruction, points: 0, choices: [], expected: '', lines: 0, sentences: [], pairs: [],
      table: { columns: [], rows: [] }, example: false, mark: 'underline', match: 'line', underline: first.underline.filter((run) => run.end <= instruction.length),
      order: [], chart: 'read', figure: null, review: null,
      picture: keepsPicture ? null : first.picture, shape: keepsPicture ? null : first.shape,
      ...(instructionPicture ? { linePictures: [instructionPicture] } : {}),
      ...(!keepsPicture && first.pictures?.length ? { pictures: first.pictures } : {}),
    });
    const opened = withoutPromptStart(first, instruction.length + 1 + head.length, 1);
    result.push({
      ...opened,
      ...(keepsPicture ? {} : { picture: null, shape: null, pictures: undefined }),
      prompt: [opening.slice(head.length), ...rest].join('\n'),
      sub: true,
    });
    for (let index = at + 1; index <= end; index++) {
      const question = questions[index];
      const letter = subLetter(question.prompt.split('\n')[0] ?? '')!;
      result.push({ ...withoutPromptStart(question, letter.length, 0), sub: true });
    }
    at = end;
  }
  return result;
}

export function readImportedPaper(raw: unknown, text?: string): ExamPaperImport {
  const answer = record(raw);
  // A reading text's pictures, or a part title's, have no place on the paper.
  const reading = answer.readingText ? record(bare(answer.readingText)) : null;
  const body = reading ? words(reading.body, limits.textBody) : '';
  let room: number = limits.questions;
  const parts: ImportedPart[] = [];
  for (const rawPart of list(answer.parts, limits.parts)) {
    const part = record(rawPart);
    // A numbered question read as its lettered sub-questions: a head and its sub-questions a), b)…, within the room left.
    const questions = withSubQuestions(list(part.questions, room).map(readQuestion)).slice(0, room);
    if (!questions.length) continue;
    room -= questions.length;
    parts.push({ title: words(unmarked(part.title).text, limits.partTitle), questions });
  }
  return withWordMarks({
    text: body ? { title: words(reading?.title, limits.textTitle), body } : null,
    parts,
  }, text);
}
