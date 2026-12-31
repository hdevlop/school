import { EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_SCALE, questionRuns, withQuestionRuns, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import type { Block, DocumentSelection, EditorDocument, EditorHost } from 'najm-editor';
import { findQuestion, formatPoints, isSubQuestion, isUntitledHead, languageDirection, languageInPart, questionLetters, questionNumbers, partLanguage, shownPoints, showsPoints, subQuestionsOf } from '@/features/Exams/paper/config/examPaperModel';
import { exerciseHeading, namedNumber } from '@/features/Exams/paper/config/exerciseNames';
import { BESIDE_DOTS, printsBeside } from '@/features/Exams/paper/config/linesBeside';
import { PAPER_LABELS } from '@/features/Exams/paper/config/paperLabels';
import { isMathLine, LONG_DOTS } from '@/features/Exams/paper/config/paperMath';
import { besideRoom, EXERCISE_NAME, INSTRUCTION, isPlainTight, NUMBER_GAP, numberDisc, PLAIN_GAP, PLAIN_INSTRUCTION, PLAIN_NUMBER, PLAIN_TIGHT, PLAIN_TOP, POINTS_GAP, QUESTION_TOP, SUB_LETTER, subIndent, UNMARKED } from '@/features/Exams/paper/config/questionHead';
import { writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { pageSetup } from '@/features/Exams/paper/config/paperPage';
import { picturedParagraph, pictureUnder, withPictureKept, withPictureLine } from '@/features/Exams/paper/config/pictureLine';
import { pictureShape, UNREAD_SHAPE } from '@/features/Exams/paper/config/pictureSize';
import { alike } from './alike';
import { applyDocumentChange, type AppliedChange, type DocumentChange, type OwnedPaper } from './applyDocumentChange';
import type { CopiedBlocks } from './copied';
import { ASK, ASKED_TEXT, askId, foldNative, idOf, isRest, PICTURED, type Words } from './nativeWords';
import { settleNative, type NativeEdit } from './nativeEdits';
import { documentBlockId, schoolHost, SCHOOL_TYPES } from './schoolHost';
import { toDocument } from './toDocument';

/**
 * F3 of the continuous editing plan: the words of short answers as the editor's
 * own text, followed by the rest of the question (its picture, its
 * lines), in place of one block of School's. The paper is stored as it always
 * was, and each change maps back to it.
 */

/**
 * The kinds whose words are plain ones: all but the two that draw something in them, the blanks of `fill_blank`
 * and the marked words of `mark`, which the editor's text has no way to hold. The answers, rows and drawings
 * under the words stay School's, each known by its ID.
 */
const NATIVE_TYPES: ReadonlySet<ExamPaperQuestion['type']> = new Set([
  'short_answer', 'writing', 'mcq', 'true_false', 'reorder', 'matching', 'transform', 'table', 'classify', 'operations', 'figure', 'chart', 'problem', 'label',
]);

/** The questions drawn so, with nothing in their words that the editor's text cannot hold. */
export const nativeQuestions = (paper: ExamPaper): ReadonlySet<string> => new Set(paper.parts.flatMap((part) => part.questions)
  .filter((question) => NATIVE_TYPES.has(question.type) && !question.linePictures?.some(Boolean)).map(({ id }) => id));

export const nativeHost: EditorHost = {
  ...schoolHost,
  // The caret in a question's words chooses the question.
  goesWith: (blockId, { blocks }) => blocks.find((block) => isRest(block) && askId(idOf(block)) === blockId)?.id ?? null,
  annotations: { ...schoolHost.annotations, [ASK]: (value) => (typeof value === 'string' && value ? [] : [{ path: '', message: 'must be an id' }]), [PICTURED]: () => [] },
  extensions: {
    ...schoolHost.extensions,
    [SCHOOL_TYPES.question]: {
      ...schoolHost.extensions![SCHOOL_TYPES.question],
      check: (data) => { const { rest: _rest, ...own } = data as Record<string, never>; return schoolHost.extensions![SCHOOL_TYPES.question].check(own); },
      // Its words are a text of the document, copied as one.
      text: (data) => ((data as { rest?: true }).rest ? '' : schoolHost.extensions![SCHOOL_TYPES.question].text!(data)),
      copy: (data, newId) => ({ ...(schoolHost.extensions![SCHOOL_TYPES.question].copy!(data, newId) as object), ...((data as { rest?: true }).rest ? { rest: true } : {}) }),
    },
  },
};

/** Whether this page draws them so: always, unless the server pauses it (`newEditing`) or its address says `?words=school`, the ways back to fields of School's if this drawing fails someone. */
export const nativeAsked = (newEditing = true) => newEditing && (typeof window === 'undefined' || new URLSearchParams(window.location.search).get('words') !== 'school');

/**
 * The number, the bold instruction and the points after its words, as the
 * paper prints them (`questionHead`, which PAPER_CSS reads too): the editor draws no mark before
 * a text, and sets a paragraph's at the margin. The number is no text: it is
 * not selected, copied or saved.
 */
export function nativeCss(paper: ExamPaper, titleHere = '', showKey = false): string {
  const plain = paper.header.numberStyle === 'plain';
  const ids = nativeQuestions(paper);
  const { pictureHeight } = pageSetup(paper.header);
  const [numbers, letters] = [questionNumbers(paper), questionLetters(paper)];
  // The grip of a chosen question stands beside its number, not on it.
  const grip = `.najm-editor:has(:is(${ASKED_TEXT})+[data-selected]) .ne-handle-move{translate:-3.5mm 0}`;
  return [grip, ...paper.parts.flatMap((part) => part.questions.map((question, at) => {
    if (!ids.has(question.id)) return '';
    // The rest of a question is the block after its words, and only there: on a printed copy its block is whole, words and all.
    const words = `.najm-editor [data-block="${askId(question.id)}"]`, block = `[data-block="${documentBlockId(`q:${question.id}`)}"]`;
    const rest = `${words}+${block}`;
    const sub = isSubQuestion(part, at);
    const language = languageInPart(part, at, partLanguage(part, paper.language));
    const named = sub ? null : exerciseHeading(paper, part, question, numbers.get(question.id) ?? at + 1, language);
    const number = sub ? `${letters.get(question.id)})` : named ?? (namedNumber(question.prompt) === null ? `${numbers.get(question.id)}${plain ? ')' : ''}` : '');
    const scale = EXAM_PAPER_TEXT_SCALE[question.textSize ?? paper.header.textSize ?? 'normal'];
    // An Arabic question on a French paper: its number and its room begin at its own side, as on the printed copy.
    const direction = languageDirection(language) === languageDirection(paper.language) ? '' : `direction:${languageDirection(language)};`;
    const own = scale / EXAM_PAPER_TEXT_SCALE[paper.header.textSize ?? 'normal'];
    const first = `${words}>[data-paragraph="0"]`;
    // A head whose title was erased: its points beside its name, and while it is chosen where a title goes.
    const untitled = !question.prompt.trim() && isUntitledHead(part, at);
    const mark = named ? `${untitled ? 'grid-column:1' : 'grid-column:1/-1'};${EXERCISE_NAME}`
      : `grid-column:1;grid-row:1/span 200;${sub ? SUB_LETTER : plain ? PLAIN_NUMBER : `display:flex;${numberDisc(scale)}`}`;
    const plainLine = paper.header.kind === 'continuous' && !sub && !named && !plain;
    const lines = question.prompt.split('\n');
    // An expression on a line of its own is set in the middle, left to right; with no words yet, dots stand for them.
    const drawn = lines.flatMap((line, index) => (isMathLine(line)
      ? [`${words}>[data-paragraph="${lines.slice(0, index).reduce((sum, each) => sum + each.length + 1, 0)}"]{direction:ltr;unicode-bidi:isolate;font-weight:700;font-size:${11.5 * scale}pt;${index ? 'text-align:center;padding:1.2mm 0' : `text-align:${language === 'ar' ? 'right' : 'left'}`}}`] : []));
    if (!question.prompt.trim()) {
      drawn.push(`${first}{display:flex}`, `${first}::after{order:2}`, untitled ? `:is(${words}:focus,${words}:has(+${block}[data-selected]))>[data-paragraph="0"]::before{content:${JSON.stringify(titleHere)};color:#9ca3af;font-style:italic;font-weight:400;margin-inline-start:1mm;order:1}`
        : `${first}::before{content:"${LONG_DOTS}";font-weight:700;order:1}`);
    }
    if (showsPoints(paper) && shownPoints(part, at) === null && !subQuestionsOf(part, at).length) {
      drawn.push(`${first}::after{content:${JSON.stringify(`(${PAPER_LABELS[language].points('…')})`)};margin-inline-start:1.5mm;${UNMARKED}}`);
    }
    // The first of its lines after its last word (linesBeside): after its points too when they are on that line, which are the same mark.
    if (printsBeside(question, showKey)) {
      const last = lines.slice(0, -1).reduce((sum, each) => sum + each.length + 1, 0);
      const said = last || !showsPoints(paper) || subQuestionsOf(part, at).length ? '' : `(${PAPER_LABELS[language].points(shownPoints(part, at) === null ? '…' : formatPoints(shownPoints(part, at)!, language))})`;
      drawn.push(`${words}>[data-paragraph="${last}"]{overflow-x:clip;padding-top:${besideRoom(paper.header)}mm}`,
        // Its number too, where that line is the first: level with its words.
        ...(last || named ? [] : [`${words}::before{translate:0 ${besideRoom(paper.header)}mm}`]),
        `${words}>[data-paragraph="${last}"]:is(*,[data-note])::after{content:${JSON.stringify(`${said ? `${said} ` : ''}${BESIDE_DOTS}`)};position:static;display:inline-block;width:${Math.round(said.length * 45) / 100}em;margin-inline-start:1.5mm;margin-inline-end:0;white-space:nowrap;text-decoration:none${said ? '' : ';font-weight:400;color:#555'}}`);
    }
    // Its picture between two of its paragraphs, drawn in the room under the first, as wide and as far from the words as the paper prints it.
    const under = pictureUnder(question);
    if (under !== null) {
      const [width, shape] = pictureRoom(question);
      const shown = `min(${width}%,${Math.round(pictureHeight * shape * 100) / 100}mm)`;
      const place = picturedParagraph(question.prompt, under);
      drawn.push(`${words}>[data-paragraph="${place.offset}"]{padding-bottom:calc(${shown}/${shape} + ${place.room}mm);background:var(--q-pic) 50% calc(100% - ${place.under}mm)/${shown} auto no-repeat}`);
    }
    return `${drawn.join('\n')}
${words}{${direction}display:grid;grid-template-columns:auto minmax(0,1fr);align-items:${untitled ? 'baseline' : 'start'};padding-top:${plain ? PLAIN_TOP : QUESTION_TOP};margin:0;${isPlainTight(paper.header) ? `line-height:${PLAIN_TIGHT.line};` : ''}${own === 1 ? '' : `font-size:${own}em;`}${sub ? `margin-inline-start:${subIndent(scale)};` : ''}${number && !named ? `column-gap:${plain && !sub ? PLAIN_GAP : NUMBER_GAP};` : ''}}
${words}>[data-paragraph]{grid-column:${number && (!named || untitled) ? '2' : '1/-1'}}
${number ? `${words}::before{content:${JSON.stringify(number)};cursor:pointer;${mark}}` : ''}
${plain ? '' : `${first}::first-line{${INSTRUCTION};${plainLine ? PLAIN_INSTRUCTION : ''}}`}
${first}[data-note]{padding-inline-end:0}
${first}[data-note]::after{position:static;display:inline-block;margin-inline-start:${POINTS_GAP}}
${rest} .q-head>.num{height:0;overflow:hidden;visibility:hidden;margin:0}
${rest} .q-head .prompt>:not(.q-pic:not(.among),.w-among){display:none}
${rest} .q{padding-top:0}
${CHOSEN(words, block)}
${FLAGGED(words, block, language === 'ar' ? 1 : -1)}`;
  }))].join('\n');
}

/** A picture's width, in per cent of its line, and its width over its height; one whose file does not say it, as a photo. */
const pictureRoom = ({ image }: ExamPaperQuestion): [number, number] => [image!.width, pictureShape(image!.src) ?? UNREAD_SHAPE];
/** The pictures `nativeCss` draws among the words, by themselves: they are long, and stay the same while the words are typed. */
export function nativePictures(paper: ExamPaper): string {
  const ids = nativeQuestions(paper);
  return paper.parts.flatMap((part) => part.questions).filter((question) => ids.has(question.id) && pictureUnder(question) !== null)
    .map((question) => `.najm-editor [data-block="${askId(question.id)}"]{--q-pic:url("${question.image!.src}")}`).join('\n');
}

/** To check (PaperEditing's `data-flag`): its bar goes on beside the words, outside them, where nothing moves. */
const FLAGGED = (words: string, block: string, side: 1 | -1) => (['f59e0b', '0ea5e9'] as const).map((color, at) =>
  `${words}:has(+${block} .q[data-flag="${at ? 'key' : 'fix'}"]){box-shadow:${side * 0.35}mm 0 0 #fff,${side * 1.25}mm 0 0 #${color}}`).join('\n') + `\n${words}+${block} .q[data-flag]::before{inset-block-start:0}`;

/** Chosen whole: one dashed line around its words and the rest of it, as around a block of School's. */
const CHOSEN = (words: string, block: string) => {
  const line = 'content:"";position:absolute;inset-inline:-2px;pointer-events:none;border:1.5px dashed color-mix(in oklab,var(--ne-accent,var(--primary)) 70%,transparent);';
  return `${words}+.ne-extension${block}[data-selected]{outline:none;position:relative}
${words}:has(+${block}[data-selected]){position:relative}
${words}+${block}[data-selected]::after{${line}top:0;bottom:-2px;border-top:0}
${words}:has(+${block}[data-selected])::after{${line}top:-2px;bottom:0;border-bottom:0}`;
};

function wordsBlock(paper: ExamPaper, question: ExamPaperQuestion): Block {
  const part = paper.parts.find((item) => item.questions.includes(question))!;
  const at = part.questions.indexOf(question);
  const points = showsPoints(paper) ? shownPoints(part, at) : null;
  const runs = questionRuns(question, 'prompt');
  const under = pictureUnder(question);
  return {
    id: askId(question.id), kind: 'text', paragraphs: question.prompt.split('\n'), ...(runs.length ? { runs } : {}),
    // Never the last line of a page before its answer lines.
    layout: question.prompt.split('\n').map((_, index) => ({
      index, keepNext: true, ...(index && index !== under ? {} : { annotations: {
        ...(index ? {} : { [ASK]: question.id, ...(points !== null ? { [SCHOOL_TYPES.points]: points } : {}) }),
        // The page is measured again when its picture is made wider or put elsewhere.
        ...(index === under ? { [PICTURED]: pictureRoom(question) } : {}),
      } }),
    })),
  } as Block;
}

/** The paper's document, the words of its short answers as the editor's own text before the rest of each. */
export function toNativeDocument(paper: ExamPaper): EditorDocument {
  const ids = nativeQuestions(paper);
  const questions = new Map(paper.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)));
  const document = toDocument(paper);
  return {
    ...document,
    blocks: document.blocks.flatMap((block): Block[] => {
      const question = block.kind === 'extension' && block.type === SCHOOL_TYPES.question && ids.has(idOf(block)) ? questions.get(idOf(block)) : undefined;
      return question && block.kind === 'extension' ? [wordsBlock(paper, question), { ...block, data: { ...block.data as object, rest: true } } as Block] : [block];
    }),
  };
}

/** `caret`: where the change was made, in the words that question had. */
const withWords = (paper: ExamPaper, words: ReadonlyMap<string, Words>, caret?: DocumentSelection | null): ExamPaper => {
  let changed = false;
  const parts = paper.parts.map((part) => {
    const questions = part.questions.map((question) => {
      const own = words.get(question.id);
      if (!own || (own.prompt === question.prompt && alike(own.runs, questionRuns(question, 'prompt')))) return question;
      changed = true;
      const at = caret && 'start' in caret && !caret.cell && caret.blockId === askId(question.id) ? caret.start : undefined;
      return withPictureKept(question, withQuestionRuns({ ...question, prompt: own.prompt }, 'prompt', own.runs as Parameters<typeof withQuestionRuns>[2]), at);
    });
    return questions.some((question, index) => question !== part.questions[index]) ? { ...part, questions } : part;
  });
  return changed ? { ...paper, parts } : paper;
};

/** The picture just put in these questions is theirs, where they have none: it goes with them, between the words it was put between (`line`), else over their lines. One drawn as a question's cannot be stays beside it. */
function withOwnPictures(paper: ExamPaper, pictured: NonNullable<Extract<ReturnType<typeof settleNative>, { status: 'done' }>['pictured']>, before: ExamPaper): ExamPaper {
  const known = new Set(before.freeBlocks?.map(({ id }) => id));
  return pictured.reduce((current, { questionId, line }) => {
    const place = findQuestion(current, questionId);
    const next = place?.part.questions[place.index + 1]?.id ?? null;
    const under = place && writingAt(current, place.part.id, next)[0];
    if (!place || place.question.image || under?.kind !== 'image' || known.has(under.id) || under.crop || under.over || under.wrap || under.foot || under.border) return current;
    const { imageWidthMin, imageWidthMax } = EXAM_PAPER_LIMITS;
    const image = { src: under.src, width: Math.max(imageWidthMin, Math.min(imageWidthMax, Math.round(under.width))) };
    return {
      ...current, freeBlocks: current.freeBlocks!.filter((block) => block !== under),
      parts: current.parts.map((part) => (part.id === place.part.id ? { ...part, questions: part.questions.map((question) => (question.id === questionId ? withPictureLine({ ...question, image }, line) : question)) } : part)),
    };
  }, paper);
}

/** `at`: the question to choose before anything of it goes; the change is not made. `selection`: where the caret goes, when it is not where the editor put it. */
export type NativeChange = (AppliedChange & { selection?: DocumentSelection; /** What the editor's document is, once settled. */ document?: EditorDocument }) | { status: 'boundary'; questionId: string };

/** What an edit did that a style of paragraph asks for by name: refused in a question's words, where the rest of an edit goes without it. */
const LOOKS = new Set<NativeEdit['operation']>(['format', 'table', 'page']);

/** `applyDocumentChange`, for a document whose questions' words are the editor's own (`toNativeDocument`). `edit`: what was done, to what was selected. */
export function applyNativeChange({ owner, paper }: OwnedPaper, { document, from, moved }: DocumentChange, edit: NativeEdit, copied?: CopiedBlocks): NativeChange {
  if (from.paper !== paper && !alike(toNativeDocument(from.paper), toNativeDocument(paper))) return { status: 'refused', reason: 'stale', detail: 'the change was made from another state of the paper' };
  const questions = new Map(paper.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)));
  const settled = settleNative(document, edit, (id) => (copied?.question(id) ?? questions.get(id))?.prompt);
  if (settled.status !== 'done') return settled;
  const folded = foldNative(settled.document);
  const said = [...folded.words.values()];
  const unkept = LOOKS.has(edit.operation) ? [...new Set(said.flatMap((item) => item.unkept))] : [];
  if (unkept.length) return { status: 'refused', reason: 'format', detail: `a question's words keep no ${unkept.join(', ')}` };
  if (said.some((item) => item.prompt.length > EXAM_PAPER_LIMITS.prompt)) return { status: 'refused', reason: 'paper', detail: 'more words than a question takes' };
  const written = withWords(paper, folded.words, edit.before);
  const result = applyDocumentChange({ owner, paper: written }, { document: folded.document, from: { owner, paper: written }, moved: settled.moved ?? moved }, copied);
  if (result.status === 'refused') return result;
  // A question just pasted has its words here for the first time.
  const next = withOwnPictures(withWords(result.paper, folded.words), settled.pictured ?? [], paper);
  return { status: 'done', paper: next, changed: next !== paper, document: settled.document, ...(settled.selection ? { selection: settled.selection } : {}) };
}
