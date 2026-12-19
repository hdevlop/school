import type { ExamPaper } from '@sms/contracts';
import { newPaperId } from '../config/examPaperModel';
import type { FreeSelection } from '../config/paperFreeText';
import { pasteSpan, type SpanContent } from '../config/paperSpan';

/**
 * A copy of several things of the paper. The clipboard holds what other
 * programs read, with a name for the copy; the copy itself stays in this
 * page's memory, and another tab of the app asks for it by that name. What
 * the clipboard says is never taken for a paper: anyone can write to it.
 */

/** What the paper's selection acts through (the builder). */
export type SpanEditor = {
  latest: () => ExamPaper;
  /** Where the teacher is writing, if they are. */
  caret: () => FreeSelection | null;
  /** The selection begins: whatever else was chosen or open is let go. */
  begin: () => void;
  /** Where the menus put what they insert. */
  select: (at: FreeSelection) => void;
  /** The caret put there, in its text. */
  write: (at: FreeSelection) => void;
  /** One step to undo; `joined`: the next change goes into that step too. */
  save: (next: ExamPaper, joined?: boolean) => boolean;
  history: (redo: boolean) => void;
  refuse: (reason: 'limit' | 'pictures' | 'caret' | 'pasteEmpty' | 'pasteDenied' | 'pasteKeys') => void;
  /** Questions went with it: said, with a way back. */
  removed: (questions: number) => void;
  toBank: (at: FreeSelection, keys: string[]) => void;
};

const MARK = 'data-exam-span';
const ASK_MS = 500;
type Copy = { token: string; plain: string; content: SpanContent };
let held: Copy | null = null;
let channel: BroadcastChannel | null = null;
const even = (text: string) => text.replace(/\r\n?/gu, '\n').trim();

/** Keeps a copy; gives the HTML that names it. */
export function holdSpan(content: SpanContent, { plain, html }: { plain: string; html: string }): string {
  held = { token: newPaperId() + newPaperId(), plain: even(plain), content };
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('exam-paper-span');
    channel.onmessage = ({ data }: MessageEvent<{ ask?: string }>) => {
      if (held && data.ask === held.token) channel?.postMessage({ token: held.token, content: held.content });
    };
  }
  return `<div ${MARK}="${held.token}">${html}</div>`;
}

/** The copy another tab holds, if one still does. */
function askTabs(token: string): Promise<SpanContent | null> {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const asking = new BroadcastChannel('exam-paper-span');
    const done = (content: SpanContent | null) => { clearTimeout(timer); asking.close(); resolve(content); };
    const timer = setTimeout(() => done(null), ASK_MS);
    asking.onmessage = ({ data }: MessageEvent<{ token?: string; content?: SpanContent }>) => { if (data.token === token && data.content) done(data.content); };
    asking.postMessage({ ask: token });
  });
}

/** The same clipboard, to read once its event is over. */
export function keptClipboard(data: DataTransfer): DataTransfer {
  const copy = new DataTransfer();
  for (const type of data.types) if (type !== 'Files') copy.setData(type, data.getData(type));
  for (const file of Array.from(data.files)) copy.items.add(file);
  return copy;
}

/**
 * The copy the clipboard names: here at once, or asked of another tab. Null
 * for anything else, words copied elsewhere among them.
 */
export function copiedSpan(data: DataTransfer): SpanContent | Promise<SpanContent | null> | null {
  const token = new RegExp(`${MARK}="([\\w-]+)"`, 'u').exec(data.getData('text/html'))?.[1];
  // A menu's paste may be given its HTML cleaned of the name: the same words, then.
  if (held && (token ? token === held.token : held.plain !== '' && even(data.getData('text/plain')) === held.plain)) return held.content;
  return token ? askTabs(token) : null;
}

/** Puts a copy at the caret as one change, or says why not. */
export function placeSpan(editor: SpanEditor, at: FreeSelection, content: SpanContent, on: ExamPaper = editor.latest()) {
  const placed = pasteSpan(on, at, content);
  if (placed.outcome !== 'placed') { editor.refuse(placed.outcome); return false; }
  if (!editor.save(placed.paper)) return false;
  editor.write(placed.at);
  return true;
}

/** Opens the selection of several things from where the teacher is writing: a phone's way in (PaperSpan). */
export const spanOpener: { current: ((at: FreeSelection) => void) | null } = { current: null };
