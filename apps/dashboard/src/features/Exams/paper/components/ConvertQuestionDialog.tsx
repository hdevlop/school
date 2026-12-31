'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ListChecks, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_POINT_STEP, roundPoints, EXAM_PAPER_LIMITS, type ExamPaper, type ExamPaperQuestion, type ExamQuestionType } from '@sms/contracts';
import { formatPoints, paperPoints, questionNumbers } from '../config/examPaperModel';
import {
  CONVERT_TYPES, convertWriting, guessConvertType, proposeQuestion, readsAs, readsType,
  type ConvertNote, type ConvertSource,
} from '../config/writingQuestion';
import { sheetWidthPx } from '../config/paperPage';
import { PaperPreview } from './PaperPreview';
import { NumberField } from './paperFields';

type Props = {
  source: ConvertSource | null;
  /** The template chosen for these words, offered first; none, a short answer. */
  as?: ExamQuestionType;
  /** The paper as it is now: the preview and the score follow it. */
  paper: ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  onClose: () => void;
  onRestoreSelection?: (at: ConvertSource['at']) => void;
  /** The paper with the question in the selection's place, and the question. */
  onConvert: (next: ExamPaper, question: ExamPaperQuestion) => void;
};

/** The preview's largest zoom, and the box's padding. */
const PREVIEW_ZOOM = 0.6;
const PREVIEW_PADDING_PX = 26;

/**
 * Words on the paper turned into a guided question: the exact selection, the
 * question it makes, its points and answer room, the paper's score before and
 * after, and the question as it prints. Nothing changes until it is confirmed.
 */
export function ConvertQuestionDialog({ source, ...props }: Props) {
  return (
    <Dialog open={Boolean(source)} onOpenChange={(open) => { if (!open) props.onClose(); }}>
      {source && <ConvertContent key={`${source.at.id}:${source.start}:${source.end}`} source={source} {...props} />}
    </Dialog>
  );
}

function ConvertContent({ source, as = 'short_answer', paper, logo, ministry, onClose, onRestoreSelection, onConvert }: Props & { source: ConvertSource }) {
  const { t } = useTranslation();
  const [type, setType] = useState<ExamQuestionType>(as);
  const types = CONVERT_TYPES.some((value) => value === as) ? CONVERT_TYPES : [as, ...CONVERT_TYPES];
  // Recognition is asked for, or the words hold what the template is made of; else the selection is the instruction, word for word.
  const [recognise, setRecognise] = useState(() => readsAs(source, as));
  const [points, setPoints] = useState<number | undefined>(undefined);
  const [zoom, setZoom] = useState(PREVIEW_ZOOM);
  // Confirmed, the new question is opened: the focus must not go back to the words it replaced, which would close it.
  const converted = useRef(false);
  const sheetWidth = sheetWidthPx(paper.header);
  const previewBox = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const fit = () => setZoom(Math.min(PREVIEW_ZOOM, Math.max(0.2, (box.clientWidth - PREVIEW_PADDING_PX) / sheetWidth)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [sheetWidth]);

  const proposal = useMemo(() => proposeQuestion(source, type, { recognise, points }), [source, type, recognise, points]);
  const next = useMemo(() => convertWriting(paper, source, proposal), [paper, source, proposal]);
  const numbers = useMemo(() => (next ? questionNumbers(next) : new Map<string, number>()), [next]);
  // The question alone on a page, under no header: how it prints, numbered as it will be.
  const shown = useMemo<ExamPaper | null>(() => next && ({
    ...next, freeBlocks: [], text: { ...next.text, none: true },
    parts: [{ id: 'convert-preview', title: '', planned: 0, questions: [proposal.question] }],
  }), [next, proposal.question]);
  const language = paper.language;
  const score = (value: number) => formatPoints(value, language);

  const toggleRecognise = (on: boolean) => {
    setRecognise(on);
    // Asked for, recognition also chooses the type the words look like; the teacher may still change it.
    if (on) setType(guessConvertType(source));
  };
  const note = (item: ConvertNote) => {
    switch (item.kind) {
      case 'pointsMoved': return t('examPaper.convert.note.pointsMoved', { points: score(item.points) });
      case 'typedPoints': return t('examPaper.convert.note.typedPoints', { text: item.text });
      case 'number': return t('examPaper.convert.note.number', { text: item.text });
      case 'subLetter': return t('examPaper.convert.note.subLetter', { text: item.text });
      case 'area': return t('examPaper.convert.note.area', { count: item.count });
      case 'answerLines': return t('examPaper.convert.note.answerLines', { count: item.count });
      case 'linearMath': return t('examPaper.convert.note.linearMath', { text: item.text });
      case 'picture': return t(`examPaper.convert.note.${item.moved ? 'pictureMoved' : 'picture'}`);
      default: return t(`examPaper.convert.note.${item.kind}`);
    }
  };
  const refused = proposal.refused
    ? t(`examPaper.convert.refused.${proposal.refused.reason}`, 'max' in proposal.refused ? { max: proposal.refused.max } : {})
    : !next ? t('examPaper.convert.noRoom') : null;

  return (
    <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-4xl flex-col gap-4 overflow-hidden rounded-xl p-4 sm:p-6"
      onCloseAutoFocus={(event) => {
        if (converted.current || onRestoreSelection) event.preventDefault();
        if (!converted.current) onRestoreSelection?.(source.gathered ? { ...source.at, end: source.at.start } : source.at);
      }}>
      <DialogHeader className="flex-row items-start gap-3 text-start">
        <ListChecks className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 space-y-1">
          <DialogTitle>{t('examPaper.convert.title')}</DialogTitle>
          <DialogDescription className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />{t('examPaper.convert.local')}
          </DialogDescription>
        </div>
      </DialogHeader>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:overflow-hidden">
        <div className="min-w-0 space-y-4 md:overflow-y-auto md:pe-1">
          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold">{t('examPaper.convert.selection')}</h3>
            <p dir="auto" className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/50 p-2 text-sm">{source.text.replaceAll(' ', '\n')}</p>
          </section>

          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-semibold">{t('examPaper.convert.type')}</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup">
              {types.map((value) => (
                <NButton key={value} type="button" size="sm" autoLoading={false} role="radio" aria-checked={type === value}
                  variant={type === value ? 'default' : 'outline'} onClick={() => { setType(value); if (!readsType(value)) setRecognise(false); }}>
                  {t(`examPaper.types.${value}`)}
                </NButton>
              ))}
            </div>
          </fieldset>

          <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 accent-primary" checked={recognise} onChange={(event) => toggleRecognise(event.target.checked)} />
            <span className="grid min-w-0 gap-0.5">
              <span>{t('examPaper.convert.recognise')}</span>
              <span className="text-xs text-muted-foreground">{t('examPaper.convert.recogniseHint')}</span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <span className="font-semibold">{t('examPaper.convert.points')}</span>
              <NumberField className="h-8 w-16 px-1 text-center tabular-nums" value={proposal.question.points} step={0.5} min={EXAM_PAPER_POINT_STEP} max={EXAM_PAPER_LIMITS.points}
                onValue={(value) => { const marks = roundPoints(value); if (marks > 0) setPoints(marks); }} />
            </label>
            {next && (
              <span className={cn('tabular-nums', paperPoints(next) !== paperPoints(paper) && 'font-medium text-amber-700 dark:text-amber-300')}>
                {t('examPaper.convert.score', { before: score(paperPoints(paper)), after: score(paperPoints(next)) })}
              </span>
            )}
          </div>

          {proposal.notes.length > 0 && (
            <section className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" aria-live="polite">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold"><AlertTriangle className="size-4 shrink-0" aria-hidden />{t('examPaper.convert.changes')}</h3>
              <ul className="list-disc space-y-1 ps-5 text-sm">
                {proposal.notes.map((item, index) => <li key={index} dir="auto">{note(item)}</li>)}
              </ul>
            </section>
          )}
          {refused && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{refused}</p>}
        </div>

        <section className="flex min-h-[16rem] flex-col overflow-hidden rounded-lg border bg-muted/70" aria-label={t('examPaper.convert.preview')}>
          <h3 className="shrink-0 border-b bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('examPaper.convert.preview')}</h3>
          <div ref={previewBox} className="min-h-0 flex-1 overflow-auto p-3 [&_[data-block=header]]:hidden">
            {shown && (
              <div className="relative mx-auto w-fit">
                <PaperPreview paper={shown} numbers={numbers} activeQuestionId={null} showKey={false}
                  logo={logo ?? null} ministry={ministry ?? null} emptyText="" style={{ zoom }} />
              </div>
            )}
          </div>
        </section>
      </div>

      <DialogFooter className="gap-2">
        <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.convert.cancel')}</NButton>
        <NButton type="button" autoLoading={false} disabled={!next} onClick={() => {
          if (!next) return;
          converted.current = true;
          onConvert(next, proposal.question);
        }}>
          {t('examPaper.convert.confirm')}
        </NButton>
      </DialogFooter>
    </DialogContent>
  );
}
