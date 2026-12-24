'use client';

import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { AlertCircle, FileUp, ShieldCheck, Sparkles, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, NFileTypeIcon, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaperImport, ExamPaperImportRequest, ExamPaperLanguage } from '@sms/contracts';
import { IMPORT_ACCEPT, importFiles, isDocx, isWholePaper, withChosenFiles, type ImportStep } from '../config/paperImport';
import { keepImportPages, withCutPictures } from '../config/paperImportPictures';
import { ImportProgress, readProblem } from './ImportProgress';

type Props = {
  open: boolean;
  onClose: () => void;
  language: ExamPaperLanguage;
  read: (body: ExamPaperImportRequest) => Promise<ExamPaperImport>;
  onRead: (read: ExamPaperImport) => void;
  /** A Word file, imported as it is on this device: chosen here, it leaves this dialog at once. */
  onWord: (file: File) => void;
  /** A PDF or photos already chosen, from a folder: read at once. */
  given?: readonly File[] | null;
};

/** What a teacher imports, told apart without its bytes: each file's name, size and date. */
const importSignature = (language: ExamPaperLanguage, files: File[]) => JSON.stringify([language, files.map((file) => [file.name, file.size, file.lastModified])]);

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
 * The paper's one import. A Word file comes in as it is, without AI; the
 * teacher may then have its writing turned into questions (AiConvertDialog).
 * A PDF and photos hold no writing to bring in: the AI reads them, and what
 * it read is added as one change to undo.
 */
export function ImportPaperDialog({ open, onClose, language, read, onRead, onWord, given }: Props) {
  const { t } = useTranslation();
  const hintId = useId();
  const [files, setFiles] = useState<File[]>(() => [...given ?? []]);
  const [dragging, setDragging] = useState(false);
  const [step, setStep] = useState<ImportStep | null>(null);
  const [times, setTimes] = useState({ startedAt: 0, readAt: 0 });
  const reading = step !== null;
  const [problem, setProblem] = useState<string | null>(null);
  // What was last imported here: the same again asks for a fresh reading, since
  // a teacher who imports a paper twice in a row is fixing a wrong one.
  const lastImport = useRef<string | null>(null);

  const close = () => { setFiles([]); setDragging(false); setProblem(null); onClose(); };
  const choose = (chosen: File[]) => {
    const next = withChosenFiles(files, chosen);
    if (!next.problem && next.files.length === 1 && isDocx(next.files[0])) {
      close();
      onWord(next.files[0]);
      return;
    }
    setFiles(next.files);
    setProblem(next.problem);
  };
  const photos = files.length > 0 && !files.some(isWholePaper);
  const ready = files.length > 0;

  const submit = async () => {
    if (!ready || reading) return;
    setStep('prepare');
    setTimes({ startedAt: Date.now(), readAt: Date.now() });
    setProblem(null);
    try {
      const body: ExamPaperImportRequest = { language, files: await importFiles(files) };
      const sent = importSignature(language, files);
      setStep('read');
      setTimes((current) => ({ ...current, readAt: Date.now() }));
      const result = await read(sent === lastImport.current ? { ...body, fresh: true } : body);
      lastImport.current = sent;
      setStep('add');
      // The figures the model found, cut out of the pages given. The pages stay in this tab while the teacher checks
      // the paper, to cut a picture again. A picture that cannot be cut never costs the paper read.
      keepImportPages(files);
      const withPictures = await withCutPictures(result, files).catch(() => result);
      // A moment on the full bar, so the end is seen before the paper changes.
      await new Promise((resolve) => setTimeout(resolve, 600));
      onRead(withPictures);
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
    if (started.current || !given?.length) return;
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
          <NButton type="button" autoLoading={false} loading={reading} disabled={!ready} onClick={() => void submit()}>
            {!reading && <Sparkles className="size-4" aria-hidden />}{t('examPaper.paste.import')}
          </NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
