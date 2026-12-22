import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from 'najm-i18n/react';
import { Toaster } from 'najm-kit';
import type { ExamPaper, ExamPaperState } from '@sms/contracts';
import { translations } from '@sms/contracts/locales';
import { PaperDocument, type PaperDocumentHandle } from '../../../../src/features/Exams/paper/components/PaperDocument';
import { emptyPaper } from '../../../../src/features/Exams/paper/config/examPaperModel';
import { useExamPaperEditor } from '../../../../src/features/Exams/paper/hooks/useExamPaperEditor';
import { BASELINE } from '../baseline/papers';

// Papers in najm-editor over School's own undo steps and saving, as the builder will hold them: `?paper=`, `?owner=`, `?read`, `?key`.
const asked = new URLSearchParams(window.location.search);
const PAPERS: Record<string, ExamPaper> = { ...Object.fromEntries(Object.entries(BASELINE).map(([name, { paper }]) => [name, paper])), blank: { ...emptyPaper(), text: { none: true, title: '', body: '' }, parts: [] }, fresh: emptyPaper() };

type Live = {
  editor: ReturnType<typeof useExamPaperEditor>; paper: PaperDocumentHandle; show: (owner: string, paper: string) => void; key: (on: boolean) => void;
};
declare global {
  interface Window { live: Live; saves: { owner: string; paper: ExamPaper; at: number }[]; saving: { fail: boolean; wait: number } }
}
window.saves = [];
window.saving = { fail: false, wait: 0 };
const describe = (paper: ExamPaper) => paper;

function Open({ owner, name, showKey, onLive }: { owner: string; name: string; showKey: boolean; onLive: (live: Pick<Live, 'editor' | 'paper'>) => void }) {
  const handle = useRef<PaperDocumentHandle>(null);
  const save = useCallback(async (paper: ExamPaper) => {
    const { fail, wait } = window.saving;
    await new Promise((done) => { setTimeout(done, wait); });
    if (fail) throw new Error('down');
    window.saves.push({ owner, paper: structuredClone(paper), at: Date.now() });
    return { updatedAt: `save-${window.saves.length}` } as ExamPaperState;
  }, [owner]);
  const readOnly = asked.has('read');
  const [initial] = useState(() => structuredClone(PAPERS[name]));
  const editor = useExamPaperEditor({ initial, save: readOnly ? null : save, keep: { examId: owner, version: 'first' } });
  useEffect(() => { onLive({ editor, paper: { focus: () => handle.current!.focus(), print: (...args) => handle.current!.print(...args) } }); });
  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <output id="status">{editor.status}</output>
      <div style={{ flex: 1, minHeight: 0 }}>
        <PaperDocument handle={handle} owner={owner} editor={editor} describe={describe} readOnly={readOnly} showKey={showKey} canSeeKey={!asked.has('nokey')} logo={null} ministry={null} />
      </div>
    </div>
  );
}

function App() {
  const [open, setOpen] = useState({ owner: asked.get('owner') ?? 'exams:one', name: asked.get('paper') ?? 'mixed' });
  const [showKey, setShowKey] = useState(asked.has('key'));
  // As the builder is mounted: anew for each owner's paper.
  return <Open key={open.owner} {...open} showKey={showKey} onLive={(live) => { window.live = { ...live, show: (owner, name) => setOpen({ owner, name }), key: setShowKey }; }} />;
}

const language = asked.get('lang') ?? 'fr';
document.documentElement.lang = language;
document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
createRoot(document.getElementById('app')!).render(
  <StrictMode><I18nProvider translations={translations} initialLanguage={language}><App /><Toaster richColors position="top-center" /></I18nProvider></StrictMode>,
);
