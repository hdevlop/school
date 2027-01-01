import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'najm-i18n/react';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { PaperSummary } from '../../../src/features/Exams/paper/components/BuilderHeader';
import { imageEditor } from '../../../src/features/Exams/paper/components/FreeImage';
import { tableEditor } from '../../../src/features/Exams/paper/components/FreeTable';
import { usePaperFind } from '../../../src/features/Exams/paper/components/PaperFind';
import { PreviewPanel, type PaperEditBar } from '../../../src/features/Exams/paper/components/PreviewPanel';
import { QuestionRibbonTools } from '../../../src/features/Exams/paper/components/ribbonTabs';
import { clearedPaper, createQuestion, emptyPaper, questionNames, questionNumbers, updateQuestion } from '../../../src/features/Exams/paper/config/examPaperModel';
import type { TableCell } from '../../../src/features/Exams/paper/config/freeTable';
import { BLOCK } from '../../../src/features/Exams/paper/config/paperPages';
import { cellId } from '../../../src/features/Exams/paper/config/tableWriting';
import { paperPrintHtml } from '../../../src/features/Exams/paper/config/paperDocument';
import { withWritingBlock, type FreeSelection } from '../../../src/features/Exams/paper/config/paperFreeText';
import { useExamPaperEditor } from '../../../src/features/Exams/paper/hooks/useExamPaperEditor';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const gap = { partId: null, beforeQuestionId: null };

/** A writing, a table, a picture, a writing, then a question. */
function populated(): ExamPaper {
  const paper = clearedPaper(emptyPaper({ language: 'fr' }));
  return {
    ...paper,
    freeBlocks: [
      { id: 'text', kind: 'text', ...gap, paragraphs: ['Lis le texte', 'اقرأ النص', 'Fin'] },
      { id: 'table', kind: 'table', ...gap, align: ['left', 'left'], header: true, rows: [['A', 'B'], ['1', '2'], ['3', '4']] },
      { id: 'picture', kind: 'image', ...gap, src: PIXEL, width: 30, ratio: 1, align: 'left' },
      { id: 'after', kind: 'text', ...gap, paragraphs: ['Après'] },
    ],
    parts: [{ id: 'part', title: 'Partie', questions: [{ ...createQuestion('short_answer', { prompt: 'Une question', points: 2 }), id: 'q1' }, { ...createQuestion('short_answer', { prompt: 'Une autre', points: 2 }), id: 'q2' }] }],
  } as ExamPaper;
}

/** A bilingual paper of several pages: « chat » in its texts, a table and the answer key, its words in bold, and « القط » with and without its marks. */
function searched(): ExamPaper {
  const paper = clearedPaper(emptyPaper({ language: 'fr' }));
  return {
    ...paper,
    freeBlocks: [
      { id: 'text', kind: 'text', ...gap, paragraphs: ['Le chat dort. Le Chat mange.', 'القِطُّ ينام، القط يأكل'], runs: [{ start: 3, end: 7, bold: true, color: 'c00000' }] },
      { id: 'table', kind: 'table', ...gap, align: ['left', 'left'], header: true, rows: [['Animal', 'Cri'], ['un chat', 'miaule']] },
      { id: 'long', kind: 'text', ...gap, paragraphs: [...Array.from({ length: 60 }, (_, index) => `Ligne ${index + 1}`), 'Un dernier chat'] },
    ],
    parts: [{ id: 'part', title: 'Partie', questions: [
      { ...createQuestion('short_answer', { prompt: 'Décris le chat', points: 2 }), id: 'q1', expected: 'Le chat est gris' },
      { ...createQuestion('fill_blank', { prompt: 'Le chat boit du ____ et le ____ dort.', points: 2 }), id: 'q2', expected: 'lait ; chat' },
      { ...createQuestion('table', { prompt: 'Complète', points: 2 }), id: 'q3', table: { columns: ['Pays'], rows: [['Réponse : {Rabat}']] } },
    ] }],
  } as ExamPaper;
}

/** A wide table, a tall picture and questions over several pages, each with its answer: what a page's setup is checked on. */
function long(language: 'fr' | 'ar'): ExamPaper {
  const paper = emptyPaper({ language, header: { kind: 'continuous', subject: 'Mathématiques', school: 'École Test', totalPoints: 20 } });
  return {
    ...paper,
    freeBlocks: [
      { id: 'table', kind: 'table', ...gap, align: Array(10).fill('left'), header: true, rows: [0, 1, 2].map((row) => Array.from({ length: 10 }, (_, column) => `Colonne${row}${column}`)) },
      { id: 'tall', kind: 'image', ...gap, src: PIXEL, width: 60, ratio: 0.5, align: 'left' },
    ],
    parts: [{ id: 'part', title: 'Partie', questions: Array.from({ length: 16 }, (_, index) => ({ ...createQuestion('short_answer', { prompt: `Question numero ${index + 1}`, expected: `REPONSE${index + 1}`, lines: 3, points: 1 }), id: `q${index + 1}` })) }],
  } as ExamPaper;
}

const asked = new URLSearchParams(window.location.search);
const started = asked.has('long') ? long(asked.has('ar') ? 'ar' : 'fr')
  : asked.has('blank') ? clearedPaper(emptyPaper({ language: 'fr' })) : asked.has('find') ? searched() : populated();
const log: string[] = [];
const state = { fail: false, changes: 0, paper: started };
Object.assign(window, { log, state });
const note = (name: string) => () => { log.push(name); };

/** What ExamPaperBuilder gives the panel, without its API, its dialogs or its forms. */
function Fixture() {
  const reading = asked.has('read');
  const editor = useExamPaperEditor({
    initial: started,
    save: async () => {
      log.push('save');
      if (state.fail) throw new Error('refused');
      return { updatedAt: 'saved' } as ExamPaperState;
    },
  });
  const { paper, latest, undo, redo } = editor;
  useEffect(() => {
    state.paper = paper;
    // What the builder gives the print frame.
    Object.assign(window, { printHtml: () => paperPrintHtml(paperRef.current!, { title: 'Test', language: paper.language, origin: '' }) });
  });
  const change: typeof editor.change = useCallback((update, options) => { state.changes++; return editor.change(update, options); }, [editor]);
  const [cell, setCell] = useState<TableCell | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [focus, setFocus] = useState<FreeSelection | null>(null);
  const [showKey, setShowKey] = useState(false);
  const at = useRef<FreeSelection>({ ...gap, start: 0, end: 0 });
  const paperRef = useRef<HTMLDivElement>(null);
  const none = () => { setCell(null); setPicture(null); setQuestion(null); };
  const history = (forward: boolean) => { if (forward) redo(); else undo(); };
  const write = (request: FreeSelection) => { none(); setFocus(request); };
  const save = (next: ExamPaper, typingId?: string) => change(() => next, { undoable: !typingId, typingId });
  const table = tableEditor({
    active: cell, label: (r, c) => r + ':' + c, choose: (next) => { setPicture(null); setQuestion(null); setCell(next); }, history, latest, save,
    invalid: note('invalid'), refuse: note('refused'), remove: () => true, write,
  });
  const image = imageEditor({
    active: picture, label: 'Picture', resizeLabel: 'Resize', choose: (next) => { setCell(null); setQuestion(null); setPicture(next); }, latest, save, write,
    refuse: note('refused'), confirmReduced: () => true,
  });
  const { bar, onKey } = usePaperFind({
    paper, latest, readOnly: reading, pages: paperRef, showKey, onShowKey: setShowKey,
    change: (next) => { change(() => next, { undoable: true }); },
    from: () => (cell ? { key: `${BLOCK.table(cell.id)}:${cell.row}:${cell.column}`, start: 0 } : at.current.id ? { key: BLOCK.free(at.current.id), start: at.current.start } : null),
    onLeave: ({ place, start, end }) => {
      if (place.kind === 'writing') write({ ...gap, id: place.blockId, start, end });
      else if (place.kind === 'grid') { none(); setCell({ id: place.blockId, row: place.row, column: place.column }); setFocus({ ...gap, id: cellId(place.blockId, place), start, end }); }
      else if (place.kind === 'question') { none(); setQuestion(place.questionId); }
    },
    onUndo: undo, onReplaced: (message) => { log.push('replaced ' + message); },
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => { onKey(event); };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [onKey]);
  const open = question ? paper.parts[0]?.questions.find((item) => item.id === question) : undefined;
  const edit: PaperEditBar = {
    canUndo: editor.canUndo, canRedo: editor.canRedo, onUndo: undo, onRedo: redo,
    onPaper: {
      question: (id, update) => change((current) => updateQuestion(current, id, update), { undoable: true }), part() {}, text() {}, textStyle() {},
      writing: {
        table, image, label: 'Text', history, focus, focused: () => setFocus(null), enter: none, select: (selection) => { at.current = selection; },
        confirmPaste: () => true, pasteError: (reason) => { log.push(reason); }, pasteWord: note('word'),
        commit: (block, separate, before) => change((current) => withWritingBlock(current, block, before) ?? current, { undoable: separate, typingId: block.id }),
      },
    },
    onLayout: (patch, typingId) => change((current) => ({ ...current, header: { ...current.header, ...patch } }), typingId ? { typingId } : { undoable: true }),
    onQuestionLayout: note('questionLayout'), onInsert: note('insert'), onWriting: note('writing'), onTable: note('table'), onImage: note('image'), onLines: note('lines'),
    onWritingPageBreak: note('pageBreak'), onAddPart: note('part'), onRecognise: note('recognise'), onAddSub: note('sub'), onDiagram: note('diagram'), onBank: note('bank'), onExpected: note('expected'), onInsertPicture: note('questionPicture'), onInsertShape: note('shape'),
    onDetails: note('details'), onMedia: note('media'), onPlan: note('plan'), onFormat: note('format'), review: null, panel: null, tools: null,
    ribbonTools: open && (
      <QuestionRibbonTools question={open} name="1" onPaper={false} canMoveUp={false} canMoveDown onPoints={note('points')} onMove={note('move')} onDuplicate={note('duplicate')} onSaveToBank={note('bank')}
        onDelete={note('delete')} onEdit={note('edit')} onClose={none} />
    ),
  };
  return (
    <div style={{ height: '100vh' }}>
      <PreviewPanel paper={paper} numbers={questionNumbers(paper)} activeQuestionId={question} showKey={showKey} onShowKeyChange={setShowKey} paperRef={paperRef}
        onSelectQuestion={(id) => { none(); setQuestion(questionNames(paper).has(id) ? id : null); }}
        onPrint={(kind) => { log.push('print ' + kind); }} onExport={(kind) => { log.push('export ' + kind); }} exportKey={!reading} find={bar} onShortcuts={note('shortcuts')}
        summary={<PaperSummary duration="1 h" count={2} points={4} total={10} showPoints />}
        file={{
          owner: asked.has('assessment') ? 'assessments' : 'exams', examLabel: 'Mathématiques · CM1 - A, B', status: 'draft',
          save: { status: editor.status, at: editor.savedAt, retry: () => void editor.flush() },
          ...(reading ? {} : { onDetails: note('details'), onTemplates: note('templates'), onOpenWord: note('open'), onPublish: note('publish') }),
        }}
        edit={reading ? undefined : edit} />
    </div>
  );
}

// With no catalog, each word is its key: what the test names.
createRoot(document.getElementById('app')!).render(
  <StrictMode><I18nProvider translations={{ fr: {} }} initialLanguage="fr"><Fixture /></I18nProvider></StrictMode>,
);
