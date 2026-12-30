import type { Block, DocumentOperation, DocumentPoint, DocumentSelection, EditorDocument, TextBlock } from 'najm-editor';
import { newPaperId } from '@/features/Exams/paper/config/examPaperModel';
import { asked, askedAt, askId, beginsIn, cutText, idOf, isRest, joinText, sourceOf, unasked, wordsOf } from './nativeWords';
import { BLOCK_ID } from './schoolHost';

/** What the editor did: to which document, and what was selected in it. */
export type NativeEdit = { base: EditorDocument; before: DocumentSelection | null; after: DocumentSelection | null; operation: DocumentOperation | 'undo' | 'redo' };

export type Settled =
  | { status: 'done'; document: EditorDocument; /** The question dragged. */ moved?: string; /** Where the caret goes, when what it was in has another name. */ selection?: DocumentSelection; /** The questions a picture was put in, and the paragraph of their words it stands under; null under them all. */ pictured?: readonly { questionId: string; line: number | null }[] }
  | { status: 'boundary'; questionId: string }
  | { status: 'refused'; reason: 'structure'; detail: string };

type Place = { index: number; offset: number; whole: boolean };
/** Edits that take away what is selected. */
const TAKES = new Set<NativeEdit['operation']>(['write', 'delete', 'paste']);
const refused = (detail: string): Settled => ({ status: 'refused', reason: 'structure', detail });
const nameOf = (at: DocumentSelection | null) => (!at ? null : 'blockId' in at ? at.blockId : 'anchor' in at && at.anchor.blockId === at.focus.blockId ? at.anchor.blockId : null);

/** The two ends of a selection over more than one text, in reading order. */
function endsOf({ blocks }: EditorDocument, at: DocumentSelection | null): [Place, Place] | null {
  if (!at || !('anchor' in at)) return null;
  const place = (point: DocumentPoint): Place => ({ index: blocks.findIndex((block) => block.id === point.blockId), offset: point.whole ? 0 : point.offset ?? 0, whole: Boolean(point.whole) });
  const [a, b] = [place(at.anchor), place(at.focus)];
  if (a.index < 0 || b.index < 0) return null;
  return a.index < b.index || (a.index === b.index && a.offset <= b.offset) ? [a, b] : [b, a];
}

/**
 * The document an edit leaves, each question with the words that are its own.
 * The editor knows a question's words as one text and the rest of it as one
 * thing: it joins the two ends of what is taken away, and moves, copies or
 * deletes one of the two alone. Here:
 *
 * - a question some of whose words were selected keeps the others, and all
 *   its marks, answers and lines: two questions are never made one;
 * - the rest of a question, chosen and deleted or moved, takes its words;
 * - a table put among its words stands after it, and so does a picture, which
 *   is then its own if it has none, between the same words (`pictured`);
 * - a caret at its edge joins it to nothing: it is chosen first (`boundary`);
 * - only a part of its words copied is words, never a second question.
 *
 * `source`: the words of the question a pasted one was copied from.
 */
export function settleNative(document: EditorDocument, { base, before, after, operation }: NativeEdit, source: (questionId: string) => string | undefined): Settled {
  const { blocks: own } = base;
  let blocks = [...document.blocks];
  let caret = after;
  /** The caret in a text from `from` on is in another one now, `id`. */
  const follow = (text: string, id: string, from = 0) => {
    if (caret && 'start' in caret && !caret.cell && caret.blockId === text && caret.end >= from) caret = { blockId: id, start: Math.max(0, caret.start - from), end: caret.end - from };
  };
  const find = (id: string) => blocks.findIndex((block) => block.id === id);
  const restAt = (questionId: string) => blocks.findIndex((block) => isRest(block) && idOf(block) === questionId);
  /** The question whose words a block of the base is. */
  const questionOf = (index: number) => { const next = own[index + 1]; return isRest(next) && own[index]?.id === askId(idOf(next)) ? idOf(next) : null; };
  const length = (index: number) => { const block = own[index]; return block?.kind === 'text' ? wordsOf(block).length : 0; };

  /**
   * The words of `questionId` that were not taken, `kept`, out of the text the
   * editor joined them to. `leading`: whether that text has words of its own
   * before what was written; without any, all of it is the question's.
   */
  const parted = (questionId: string, kept: TextBlock, leading: boolean): boolean => {
    const rest = restAt(questionId);
    const joined = blocks[rest - 1];
    const words = wordsOf(kept);
    if (joined?.kind !== 'text' || !wordsOf(joined).endsWith(words)) {
      if (words) return false;
      blocks.splice(rest, 0, asked(kept, questionId));
      return true;
    }
    if (!leading) {
      blocks[rest - 1] = asked(joined, questionId);
      follow(joined.id, askId(questionId));
      return true;
    }
    const cut = wordsOf(joined).length - words.length;
    const head = cutText(joined, 0, cut);
    // Two paragraphs side by side, or Enter: the line between them belongs to neither.
    const ended = head.paragraphs.length > 1 && !head.paragraphs.at(-1);
    blocks.splice(rest - 1, 1, ended ? cutText(joined, 0, cut - 1) : head, asked(kept, questionId));
    if (ended) follow(joined.id, askId(questionId), cut);
    return true;
  };

  // Two texts left side by side are joined: a question's words are a text of their own again.
  for (const block of document.blocks) {
    if (block.kind !== 'text') continue;
    let text = block;
    for (const { index, id } of beginsIn(block)) {
      if (find(askId(id)) >= 0 || !own.some((item) => item.id === askId(id))) continue;
      const start = text.paragraphs.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
      const before = cutText(text, 0, start - 1);
      blocks.splice(blocks.indexOf(text), 1, before, asked(cutText(text, start), id));
      follow(block.id, askId(id), start);
      text = before;
    }
  }

  let ends = TAKES.has(operation) ? endsOf(base, before) : null;
  if (ends) {
    const chosen = own[ends[0].index];
    if (ends[0].whole && isRest(chosen) && questionOf(ends[0].index - 1)) {
      // The rest of a question chosen is the question: its words go with it.
      const at = find(askId(idOf(chosen)));
      const [text, words] = [blocks[at], own[ends[0].index - 1]];
      if (text?.kind !== 'text' || words.kind !== 'text' || !wordsOf(text).startsWith(wordsOf(words))) return refused('the words of a question taken away are not there');
      const left = wordsOf(text).length > wordsOf(words).length ? cutText(text, wordsOf(words).length + 1) : null;
      blocks.splice(at, 1, ...(left ? [left] : []));
      ends = [{ index: ends[0].index - 1, offset: 0, whole: false }, ends[1]];
      if (left) follow(text.id, text.id, wordsOf(words).length + 1);
      else if (nameOf(caret) === text.id) caret = { before: blocks[at]?.id ?? null };
    }
    const [first, last] = ends;
    const [one, two] = [questionOf(first.index), questionOf(last.index)];
    const same = first.index === last.index;
    if (!same && two && !last.whole && restAt(two) >= 0) {
      const kept = cutText(own[last.index] as TextBlock, last.offset);
      const joined = blocks[restAt(two) - 1];
      const begins = own.findIndex((block) => block.id === joined?.id);
      // What the joined text had before the selection: the words before it in its first text, or all of one that stood before.
      const leading = begins >= 0 && (begins < first.index ? length(begins) > 0 : begins === first.index && !first.whole && first.offset > 0);
      if (!parted(two, kept, leading)) return refused('the words left of a question are not where they were');
    }
    if (!same && one && !first.whole && first.offset > 0 && restAt(one) < 0) {
      // Words before the selection are left: the question stays, answered on what it was.
      const at = blocks.findIndex((block) => askedAt(block, [one]) >= 0 || block.id === askId(one));
      const head = blocks[at];
      if (head?.kind !== 'text') return refused('the words left of a question are not where they were');
      const end = own[last.index];
      const next = own[last.index + 1];
      // The words after the selection are ordinary ones again: of its last text, or of the one that stood after it.
      const tail = end.kind === 'text' && !two && !last.whole ? cutText(end, last.offset)
        : next?.kind === 'text' && find(next.id) < 0 ? next : null;
      const words = tail ? wordsOf(tail) : '';
      const following: Block[] = [own[first.index + 1]];
      let mine: TextBlock = head;
      if (tail && words && wordsOf(head).endsWith(words)) {
        const cut = wordsOf(head).length - words.length;
        const whole = cutText(head, 0, cut);
        mine = whole.paragraphs.length > 1 && !whole.paragraphs.at(-1) ? cutText(head, 0, cut - 1) : whole;
        const other = questionOf(own.indexOf(next));
        following.push(tail === next && other ? asked(tail, other) : tail);
      }
      blocks.splice(at, 1, mine, ...following);
    }
  } else if (operation === 'delete' && before && 'start' in before && !before.cell) {
    // A key at the edge of two texts: a blank line goes, words never leave their question.
    for (const [index, block] of own.entries()) {
      const questionId = questionOf(index);
      if (!questionId || block.kind !== 'text' || find(block.id) >= 0 || restAt(questionId) < 0) continue;
      const joined = blocks[restAt(questionId) - 1];
      if (askedAt(joined, [questionId]) > 0) continue;
      const previous = own[index - 1];
      if (previous?.kind !== 'text' || joined?.id !== previous.id) continue;
      if (previous.paragraphs.at(-1)) return { status: 'boundary', questionId };
      if (!parted(questionId, block, previous.paragraphs.length > 1)) return refused('the words of a question are not where they were');
      caret = { blockId: askId(questionId), start: 0, end: 0 };
    }
  }

  // Only some of a question's words copied: words, wherever they are put.
  if (operation === 'paste') {
    const known = new Set(own.flatMap((block) => (isRest(block) ? [idOf(block)] : [])));
    for (const rest of blocks.filter(isRest)) {
      const from = sourceOf(rest);
      if (known.has(idOf(rest)) || from === undefined) continue;
      const at = blocks.indexOf(rest);
      const text = blocks[at - 1];
      const start = askedAt(text, [from]);
      if (text?.kind === 'text' && start >= 0 && text.paragraphs.slice(start).join('\n') === source(from)) continue;
      const next = blocks[at + 1];
      if (text?.kind === 'text' && next?.kind === 'text') blocks.splice(at - 1, 3, joinText(text, unasked(next))); else blocks.splice(at, 1);
    }
  }

  // Each question's words and the rest of it, one after the other.
  let moved: string | undefined;
  const pictured: { questionId: string; line: number | null }[] = [];
  /** The one thing that stands elsewhere among the others, dragged there. */
  const order = (list: readonly Block[], but?: string) => list.filter((block) => block.kind !== 'text' && block.id !== but).map(({ id }) => id).join();
  const dragged = (id: string) => operation === 'move' && order(own) !== order(document.blocks) && order(own, id) === order(document.blocks, id);
  for (const rest of blocks.filter(isRest)) {
    const questionId = idOf(rest);
    const ids = [questionId, sourceOf(rest)];
    const at = blocks.indexOf(rest);
    if (askedAt(blocks[at - 1], ids) >= 0) continue;
    const words = blocks.findIndex((block) => askedAt(block, ids) >= 0);
    if (words < 0) {
      // Its mark gone, the text that bears its name is still its words.
      const named = find(askId(questionId));
      const text = blocks[named];
      if (named === at - 1 && text?.kind === 'text') blocks[named] = asked(text, questionId);
      continue;
    }
    const text = blocks[words] as TextBlock;
    if (dragged(rest.id)) {
      // Dragged by its lines: the words go where they went.
      blocks.splice(words, 1);
      blocks.splice(blocks.indexOf(rest), 0, text);
      moved = questionId;
      continue;
    }
    const was = own.find((block) => block.id === askId(questionId));
    const between = words < at ? blocks.slice(words + 1, at) : [];
    const picture = between.findIndex((block) => block.kind === 'image' && !own.some((item) => item.id === block.id));
    blocks = blocks.filter((block) => block !== rest);
    // Split by what was put in the middle, they are one again.
    const pieces = between.filter((block): block is TextBlock => block.kind === 'text');
    const split = pieces.at(-1);
    if (picture >= 0) {
      // Begun at a paragraph's start, the words before it end with an empty one: that is no paragraph of theirs.
      const over = text.paragraphs.length - (was?.kind === 'text' && text.paragraphs.length > 1 && !text.paragraphs.at(-1) && was.paragraphs[text.paragraphs.length - 1] !== '' ? 1 : 0);
      pictured.push({ questionId, line: split && between.indexOf(split) > picture ? over - 1 : null });
    }
    if (split && was?.kind === 'text' && pieces.length === 1 && [wordsOf(text) + wordsOf(split), `${wordsOf(text)}\n${wordsOf(split)}`].includes(wordsOf(was))) {
      blocks = blocks.filter((block) => block !== split);
      blocks[words] = was;
    }
    blocks.splice(words + 1, 0, rest);
  }

  // Words may be taken away; they never leave their question by themselves.
  for (const [index, block] of own.entries()) {
    const questionId = questionOf(index);
    if (!questionId || !length(index) || TAKES.has(operation)) continue;
    const at = restAt(questionId);
    const text = blocks[at - 1];
    if (at >= 0 && (askedAt(text, [questionId]) < 0 || !wordsOf(text as TextBlock).trim()) && wordsOf(block as TextBlock).trim()) return refused('a question would be left without its words');
  }

  // Each text by the name the paper draws it with, and the caret in it.
  for (const rest of blocks.filter(isRest)) {
    const at = blocks.indexOf(rest) - 1;
    const text = blocks[at];
    const from = askedAt(text, [idOf(rest), sourceOf(rest)]);
    if (text?.kind !== 'text' || from < 0 || (!from && text.id === askId(idOf(rest)))) continue;
    const start = text.paragraphs.slice(0, from).reduce((sum, line) => sum + line.length + 1, 0);
    blocks.splice(at, 1, ...(from ? [cutText(text, 0, start - 1)] : []), asked(cutText(text, start), idOf(rest)));
    follow(text.id, askId(idOf(rest)), start);
  }
  blocks = blocks.map((block, index) => {
    const next = blocks[index + 1];
    if (block.kind !== 'text' || !own.some((item, at) => item.id === block.id && questionOf(at)) || (isRest(next) && block.id === askId(idOf(next)))) return block;
    const id = `${BLOCK_ID.free}${newPaperId()}`;
    follow(block.id, id);
    return { ...block, id };
  });
  const same = blocks.length === document.blocks.length && blocks.every((block, index) => block === document.blocks[index]);
  return { status: 'done', document: same ? document : { ...document, blocks }, ...(moved ? { moved } : {}), ...(pictured.length ? { pictured } : {}), ...(caret && caret !== after ? { selection: caret } : {}) };
}
