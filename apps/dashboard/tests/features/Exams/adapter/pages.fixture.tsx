import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { NDocumentPages, type PageLayout } from 'najm-editor/react';
import { examPaperFacts, withExamFacts, type ExamPaper } from '@sms/contracts';
import { translations } from '@sms/contracts/locales';
import { schoolHost } from '../../../../src/features/Exams/paper/adapter/schoolHost';
import { SchoolBlocks, schoolExtensions, schoolPageStyle, schoolParagraphMark, type SchoolBlockLabels } from '../../../../src/features/Exams/paper/adapter/schoolExtensions';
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
const TYPE = schoolPageStyle(paper);

declare global { interface Window { laid?: PageLayout; kinds?: Record<string, string> } }

const output = toOutput(paper, copy, { canSeeKey: true });
if (output.status !== 'done') throw new Error('refused');
// What each block of the document is, for the measure to name it as the paper's renderer does (grid:, pic:).
window.kinds = Object.fromEntries(output.document.blocks.map((block) => [block.id, block.kind]));
const source = { paper: output.paper, showKey: output.showKey, logo: null, ministry: new URL(MINISTRY_EMBLEM, window.location.origin).href };

function Pages() {
  if (output.status !== 'done') throw new Error('refused');
  const labels = (translations[paper.language] as { examPaper: { editorBlocks: SchoolBlockLabels } }).examPaper.editorBlocks;
  const extensions = useMemo(() => schoolExtensions(labels), [labels]);
  const paragraphMark = useMemo(() => schoolParagraphMark(source.paper), []);

  return (
    <SchoolBlocks value={source}>
      <style>{PAPER_BLOCK_CSS}</style>
      <NDocumentPages value={output.document} host={schoolHost} extensions={extensions} fonts={FONTS} locale={paper.language} style={TYPE} paragraphMark={paragraphMark}
        onPages={(laid) => { window.laid = laid; }} />
      {/* `?old=<block>`: that block drawn by the paper's own renderer as well, under the pages, to measure both on one page. */}
      {asked.get('old') && <div id="old" style={{ width: '192mm' }}><PaperBlock paper={output.paper} block={asked.get('old')!} showKey={output.showKey} /></div>}
    </SchoolBlocks>
  );
}

createRoot(document.getElementById('app')!).render(<StrictMode><Pages /></StrictMode>);
