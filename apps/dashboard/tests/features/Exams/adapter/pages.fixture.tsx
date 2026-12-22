import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { NDocumentEditor, NDocumentPages, type NDocumentEditorHandle, type NDocumentPagesHandle, type PageLayout } from 'najm-editor/react';
import { examPaperFacts, withExamFacts, type ExamPaper } from '@sms/contracts';
import { translations } from '@sms/contracts/locales';
import { schoolPages, type SchoolBlockLabels } from '../../../../src/features/Exams/paper/adapter/schoolExtensions';
import { toOutput, type OutputAudience } from '../../../../src/features/Exams/paper/adapter/toOutput';
import { PaperBlock, PAPER_BLOCK_CSS } from '../../../../src/features/Exams/paper/components/PaperPreview';
import { MINISTRY_EMBLEM } from '../../../../src/features/Exams/paper/config/paperDocument';
import { WRITING_FONTS } from '../../../../src/features/Exams/paper/config/writingFonts';
import { BASELINE } from '../baseline/papers';

// A baseline paper (`?paper=`) on najm-editor's pages, for its pupils or its key (`?copy=`): what E11 compares with the paper's own renderer.
const asked = new URLSearchParams(window.location.search);
/**
 * The paper as the builder draws it (its `describe`): the exam's facts laid over it, the school's name set, from the
 * exam and the school the E0 baseline opened it with (exam-builder-page's server and stand-ins).
 */
function described(written: ExamPaper): ExamPaper {
  const exam = {
    id: 'it', title: 'Examen it', date: '2026-12-20', duration: 60, totalMarks: 20, type: 'exam', planned: false, control: null, controls: [],
    subject: { id: 'S1', name: 'Mathématiques', nameAr: 'الرياضيات' }, class: { id: 'C1', name: 'CE1' }, teacher: null,
  };
  const paper = withExamFacts(written, examPaperFacts(exam as never));
  return { ...paper, header: { ...paper.header, school: 'École Test' } };
}
const paper = described(BASELINE[(asked.get('paper') ?? 'mixed') as keyof typeof BASELINE].paper);
const copy = (asked.get('copy') ?? 'pupil') as OutputAudience;
document.documentElement.lang = paper.language;

const FONTS = Object.fromEntries(Object.entries(WRITING_FONTS).map(([name, font]) => [name, font.stack]));
const labels = (translations[paper.language] as { examPaper: { editorBlocks: SchoolBlockLabels } }).examPaper.editorBlocks;

declare global {
  interface Window {
    laid?: PageLayout; kinds?: Record<string, string>;
    /** The other copy is chosen, as a teacher would, and a print is asked: `at once`, or `shown` first. */
    turn?: (copy: OutputAudience) => void; send?: (how: 'at once' | 'shown') => void;
  }
}

/** One copy, whole: what is drawn of it is made together, once. */
function copyFor(audience: OutputAudience) {
  const output = toOutput(paper, audience, { canSeeKey: true });
  if (output.status !== 'done') throw new Error('refused');
  return { output, pages: schoolPages(output, labels, { logo: null, ministry: new URL(MINISTRY_EMBLEM, window.location.origin).href }) };
}
const copies = { pupil: copyFor('pupil'), key: copyFor('key') };
// What each block of the document is, for the measure to name it as the paper's renderer does (grid:, pic:).
window.kinds = Object.fromEntries(copies[copy].output.document.blocks.map((block) => [block.id, block.kind]));

function Pages() {
  const [chosen, setChosen] = useState(copy);
  const sheets = useRef<NDocumentPagesHandle>(null);
  const editor = useRef<NDocumentEditorHandle>(null);
  const { output, pages } = copies[chosen];
  useEffect(() => {
    window.turn = setChosen;
    window.send = (how) => { void (editor.current ? editor.current.print({ preview: how === 'shown' }) : sheets.current!.print({ anyway: true })); };
  }, []);
  const drawn = { ...pages, fonts: FONTS, locale: paper.language, onPages: (laid: PageLayout) => { window.laid = laid; } };

  return (
    <>
      <style>{PAPER_BLOCK_CSS}</style>
      {/* `?reader`: in an editor that only reads, with its own print preview. */}
      {asked.has('reader') ? <NDocumentEditor ref={editor} {...drawn} readOnly /> : <NDocumentPages ref={sheets} {...drawn} />}
      {/* `?old=<block>`: that block drawn by the paper's own renderer as well, under the pages, to measure both on one page. */}
      {asked.get('old') && <div id="old" style={{ width: '192mm' }}><PaperBlock paper={output.paper} block={asked.get('old')!} showKey={output.showKey} /></div>}
    </>
  );
}

createRoot(document.getElementById('app')!).render(<StrictMode><Pages /></StrictMode>);
