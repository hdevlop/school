'use client';

import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { AlertCircle, Check, Circle, FileText, FileUp, Loader2, ShieldCheck, Sparkles, Type, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, NFileTypeIcon, Progress, Textarea, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperImport, ExamPaperImportRequest, ExamPaperLanguage } from '@sms/contracts';
import { httpStatusOf } from '@/services/apiError';
import { IMPORT_ACCEPT, IMPORT_STEPS, ImportFileError, importFiles, isDocx, isWholePaper, readingProgress, withChosenFiles, type ImportStep } from '../config/paperImport';
import { keepImportPages, withCutPictures } from '../config/paperImportPictures';
import { wordLeftovers, wordPaper, withWordPictures, type WordPaper } from '../config/paperImportWord';
import { DOCX_GAPS, type DocxGap } from '../config/docxWriting';
import type { WordItem } from '../config/paperWordImport';
import { fieldDirection } from './paperFields';

type Props = {
  open: boolean;
  onClose: () => void;
  language: ExamPaperLanguage;
  read: (body: ExamPaperImportRequest) => Promise<ExamPaperImport>;
  /** `leftovers`: a Word file read word for word, for what the AI left out to be put back; null for any other paper. */
  onRead: (read: ExamPaperImport, leftovers: WordItem[] | null) => void;
  /** A Word file imported as it is, on this device, without AI: its preview opens instead. */
  onWord?: (file: File) => void;
  /** Files already chosen, from a folder: a PDF or photos are read at once, a Word file waits for with or without AI. */
  given?: readonly File[] | null;
};

/** Why the import failed, as the teacher reads it. */
function readProblem(error: unknown) {
  if (error instanceof ImportFileError) return error.problem;
  switch (httpStatusOf(error)) {
    case 400: case 413: return 'tooLarge';
    case 422: return 'nothing';
    case 429: return 'tooOften';
    case 503: return 'off';
    default: return 'failed';
  }
}

/** What a teacher imports, told apart without its bytes: the text, or each file's name, size and date. */
const importSignature = (language: ExamPaperLanguage, mode: 'files' | 'text', text: string, files: File[]) =>
  JSON.stringify([language, mode === 'text' ? text : files.map((file) => [file.name, file.size, file.lastModified])]);

const size = (bytes: number) => bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;

function ChosenFile({ file, page, disabled, onRemove }: { file: File; page: number | null; disabled: boolean; onRemove: () => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-lg border bg-card p-2.5">
      {url
        // A local object URL of the photo just chosen: next/image has nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt="" className="size-10 shrink-0 rounded-md border object-cover" />
        : <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10"><NFileTypeIcon fileName={file.name} mimeType={file.type} size="md" /></span>}
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-sm font-medium" title={file.name}>{file.name}</span>
        <span className="text-xs text-muted-foreground">{page ? `${t('examPaper.paste.page', { number: page })} · ` : ''}{size(file.size)}</span>
      </span>
      <NButton type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={onRemove}
        aria-label={t('examPaper.paste.remove', { name: file.name })} title={t('examPaper.paste.remove', { name: file.name })}>
        <X className="size-4" aria-hidden />
      </NButton>
    </li>
  );
}

/**
 * Where the import is: the model gives no progress of its own, so while it
 * reads the bar moves on an estimate and fills when the answer comes.
 */
function ImportProgress({ step, startedAt, readAt }: { step: ImportStep; startedAt: number; readAt: number }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const current = IMPORT_STEPS.indexOf(step);
  const value = step === 'prepare' ? 4 : step === 'read' ? readingProgress((now - readAt) / 1000) : 100;
  const label = t(`examPaper.paste.steps.${step}`);
  return (
    <div role="status" className="grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3 text-sm font-medium">
        <span className="flex items-center gap-2"><Sparkles className="size-4 shrink-0 animate-pulse text-primary" aria-hidden />{label}</span>
        <span className="tabular-nums text-muted-foreground">{Math.round(value)}%</span>
      </div>
      <Progress value={value} aria-label={label} className="h-2" />
      <ol className="grid gap-1.5 text-xs">
        {IMPORT_STEPS.map((name, index) => (
          <li key={name} className={cn('flex items-center gap-2', index > current ? 'text-muted-foreground' : 'text-foreground', index === current && 'font-medium')}>
            {index < current || step === 'add'
              ? <Check className="size-3.5 shrink-0 text-green-600" aria-hidden />
              : index === current ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
                : <Circle className="size-3.5 shrink-0" aria-hidden />}
            {t(`examPaper.paste.steps.${name}`)}
          </li>
        ))}
      </ol>
      <p className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>{t('examPaper.paste.reading')}</span>
        <span className="shrink-0 tabular-nums">{t('examPaper.paste.elapsed', { seconds: Math.floor((now - startedAt) / 1000) })}</span>
      </p>
    </div>
  );
}

/**
 * The paper's one import: a whole paper read by an AI model, from a PDF,
 * photos of its pages, a Word file or its pasted text, and added to the paper
 * as one change to undo; or a Word file imported as it is, without AI.
 */
export function ImportPaperDialog({ open, onClose, language, read, onRead, onWord, given }: Props) {
  const { t } = useTranslation();
  const hintId = useId();
  const [mode, setMode] = useState<'files' | 'text'>('files');
  const [files, setFiles] = useState<File[]>(() => [...given ?? []]);
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [step, setStep] = useState<ImportStep | null>(null);
  const [times, setTimes] = useState({ startedAt: 0, readAt: 0 });
  const reading = step !== null;
  const [problem, setProblem] = useState<string | null>(null);
  // What was last imported here: the same again asks for a fresh reading, since
  // a teacher who imports a paper twice in a row is fixing a wrong one.
  const lastImport = useRef<string | null>(null);

  const close = () => { setMode('files'); setFiles([]); setText(''); setDragging(false); setProblem(null); onClose(); };
  const choose = (chosen: File[]) => {
    const next = withChosenFiles(files, chosen);
    setFiles(next.files);
    setProblem(next.problem);
  };
  const photos = files.length > 0 && !files.some(isWholePaper);
  const ready = mode === 'files' ? files.length > 0 : text.trim().length > 0;
  // One Word file: imported as it is for free, or read by the AI. Anything else only the AI reads.
  const wordFile = onWord && mode === 'files' && files.length === 1 && isDocx(files[0]) ? files[0] : null;

  const submit = async () => {
    if (!ready || reading) return;
    setStep('prepare');
    setTimes({ startedAt: Date.now(), readAt: Date.now() });
    setProblem(null);
    try {
      const word = mode === 'files' ? files.find(isDocx) : undefined;
      // A Word file's text marks where its pictures stand; the model sees them small, the paper gets them whole.
      const wordRead: WordPaper | null = word ? await wordPaper(new Uint8Array(await word.arrayBuffer())) : null;
      const body: ExamPaperImportRequest = mode === 'text'
        ? { language, text }
        : wordRead ? { language, text: wordRead.text, ...(wordRead.seen.length ? { pictures: wordRead.seen } : {}) }
          : { language, files: await importFiles(files) };
      const sent = importSignature(language, mode, text, files);
      setStep('read');
      setTimes((current) => ({ ...current, readAt: Date.now() }));
      const result = await read(sent === lastImport.current ? { ...body, fresh: true } : body);
      lastImport.current = sent;
      setStep('add');
      // The figures the model found, cut out of the pages given, or a Word file's own pictures where the model put them.
      // The pages stay in this tab while the teacher checks the paper, to cut a picture again.
      // A picture that cannot be cut or placed never costs the paper read.
      const pages = mode === 'files' && !word ? files : null;
      keepImportPages(pages);
      const withPictures = pages ? await withCutPictures(result, pages).catch(() => result)
        : wordRead?.pictures.length ? await withWordPictures(result, wordRead).catch(() => result) : result;
      // The file read again here word for word: what the AI left out is put back on the paper, never lost.
      const labels = Object.fromEntries((Object.keys(DOCX_GAPS) as DocxGap[]).map((kind) => [kind, t(`examPaper.word.gap.${kind}`)])) as Record<DocxGap, string>;
      const leftovers = word && wordRead ? await wordLeftovers(new Uint8Array(await word.arrayBuffer()), result, wordRead, labels).catch(() => null) : null;
      // A moment on the full bar, so the end is seen before the paper changes.
      await new Promise((resolve) => setTimeout(resolve, 600));
      onRead(withPictures, leftovers);
      setStep(null);
      close();
    } catch (error) {
      setStep(null);
      setProblem(readProblem(error));
    }
  };

  // Chosen and confirmed before the paper opened: not asked for again.
  const started = useRef(false);
  const begin = useEffectEvent(() => { void submit(); });
  useEffect(() => {
    if (started.current || !given?.length || given.some(isDocx)) return;
    started.current = true;
    begin();
  }, [given]);

  const dropzone = (
    <label
      onDragOver={(event) => { event.preventDefault(); if (!reading) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => { event.preventDefault(); setDragging(false); if (!reading) choose([...event.dataTransfer.files]); }}
      className={cn(
        'group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 text-center transition-colors',
        'hover:border-primary/60 hover:bg-primary/5 has-[input:focus-visible]:border-primary has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50',
        files.length ? 'flex-row gap-3 py-3' : 'py-9',
        dragging && 'border-primary bg-primary/10',
        reading && 'pointer-events-none opacity-60',
      )}>
      <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-sm ring-1 ring-border transition-transform group-hover:scale-105', files.length ? 'size-8' : 'size-12')}>
        <FileUp className={files.length ? 'size-4' : 'size-5'} />
      </span>
      <span className="text-sm font-medium">
        {!files.length ? t('examPaper.paste.drop') : photos ? t('examPaper.paste.addPages') : t('examPaper.paste.replace')}
      </span>
      {!files.length && <span id={hintId} className="text-xs text-muted-foreground">{t('examPaper.paste.kinds')}<br />{t('examPaper.paste.limits')}</span>}
      <input type="file" multiple accept={IMPORT_ACCEPT} disabled={reading} className="sr-only" aria-describedby={hintId} aria-label={t('examPaper.paste.drop')}
        onChange={(event) => { const chosen = [...(event.target.files ?? [])]; event.target.value = ''; choose(chosen); }} />
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !reading) close(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl gap-5 overflow-y-auto rounded-xl p-5 sm:p-6" onEscapeKeyDown={(event) => { if (reading) event.preventDefault(); }}>
        <DialogHeader className="flex-row items-start gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileUp className="size-5" /></span>
          <div className="grid min-w-0 gap-1">
            <DialogTitle>{t('examPaper.paste.title')}</DialogTitle>
            <DialogDescription>{t('examPaper.paste.description')}</DialogDescription>
          </div>
        </DialogHeader>

        <div role="tablist" aria-label={t('examPaper.paste.title')} className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {([['files', FileText], ['text', Type]] as const).map(([value, Icon]) => (
            <button key={value} type="button" role="tab" aria-selected={mode === value} disabled={reading}
              onClick={() => { setMode(value); setProblem(null); }}
              className={cn('flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60',
                mode === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-4" aria-hidden />{t(`examPaper.paste.modes.${value}`)}
            </button>
          ))}
        </div>

        {mode === 'files' ? (
          <div className="grid min-w-0 gap-3">
            {!reading && dropzone}
            {files.length > 0 && (
              <ul className="grid gap-2" aria-label={t('examPaper.paste.chosen')}>
                {files.map((file, index) => (
                  <ChosenFile key={`${file.name}-${file.size}-${file.lastModified}-${index}`} file={file} page={photos ? index + 1 : null} disabled={reading}
                    onRemove={() => { setFiles((current) => current.filter((_, at) => at !== index)); setProblem(null); }} />
                ))}
              </ul>
            )}
          </div>
        ) : (
          <Textarea dir={fieldDirection(text)} value={text} onChange={(event) => setText(event.target.value)} rows={10} autoFocus disabled={reading}
            placeholder={t('examPaper.paste.placeholder')} aria-label={t('examPaper.paste.modes.text')}
            className="min-h-48 w-full resize-y bg-background p-3 text-sm" />
        )}

        {wordFile && !reading && (
          <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">{t('examPaper.paste.wordChoice')}</p>
        )}

        {step ? (
          <ImportProgress step={step} startedAt={times.startedAt} readAt={times.readAt} />
        ) : problem ? (
          <p role="alert" className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />{t(`examPaper.paste.problems.${problem}`)}
          </p>
        ) : (
          <p className="flex gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0" aria-hidden />{t('examPaper.paste.privacy')}
          </p>
        )}

        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} onClick={close} disabled={reading}>{t('examPaper.paste.cancel')}</NButton>
          {wordFile && (
            <NButton type="button" variant="outline" autoLoading={false} disabled={reading} onClick={() => { close(); onWord?.(wordFile); }}>
              <FileText className="size-4" aria-hidden />{t('examPaper.paste.withoutAi')}
            </NButton>
          )}
          <NButton type="button" autoLoading={false} loading={reading} disabled={!ready} onClick={() => void submit()}>
            {!reading && <Sparkles className="size-4" aria-hidden />}{t('examPaper.paste.import')}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
