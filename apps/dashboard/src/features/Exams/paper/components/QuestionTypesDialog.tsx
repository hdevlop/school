'use client';

import { useState, type ReactNode } from 'react';
import { ArrowDownUp, ArrowRight, BookOpenText, Check, ListPlus, X } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, NajmScroll } from 'najm-kit';
import { EXAM_QUESTION_TYPE_VALUES, type ExamQuestionType } from '@sms/contracts';
import { MATH_QUESTION_TYPES } from '../config/examPaperModel';
import { usePartTranslation } from './partLanguage';
import { PanelTabs } from './BuilderPanel';

type Text = ReturnType<typeof usePartTranslation>['t'];

/** A line of text in a sketch: a grey bar, so the sketch reads in every language. */
function Bar({ width, className }: { width: string; className?: string }) {
  return <span aria-hidden className={cn('block h-1.5 shrink-0 rounded-full bg-muted-foreground/30', className)} style={{ width }} />;
}

/** Where the pupil writes: a dotted line. */
function Blank({ width = '100%' }: { width?: string }) {
  return <span aria-hidden className="block h-2.5 shrink-0 border-b border-dotted border-muted-foreground/70" style={{ width }} />;
}

function Tick({ checked }: { checked?: boolean }) {
  return (
    <span aria-hidden className={cn('flex size-2.5 shrink-0 items-center justify-center rounded-[2px] border border-muted-foreground/60', checked && 'border-primary bg-primary')}>
      {checked && <Check className="size-2 text-primary-foreground" strokeWidth={4} />}
    </span>
  );
}

/** What a question of this type looks like on the pupil's paper, in miniature. */
function TypeSketch({ type }: { type: ExamQuestionType }) {
  switch (type) {
    case 'mcq':
      return (
        <div className="grid gap-1.5">
          <Bar width="75%" className="bg-foreground/40" />
          {[false, true, false].map((checked, index) => (
            <span key={index} className="flex items-center gap-1.5"><Tick checked={checked} /><Bar width={['45%', '60%', '35%'][index]} /></span>
          ))}
        </div>
      );
    case 'true_false':
      return (
        <div className="grid gap-2 pt-1">
          {['70%', '55%', '65%'].map((width, index) => (
            <span key={index} className="flex items-center gap-1.5">
              <Bar width={width} />
              <span className="ms-auto flex gap-1">
                <span aria-hidden className={cn('flex size-3 items-center justify-center rounded-[2px] border border-muted-foreground/60', index !== 1 && 'border-primary bg-primary text-primary-foreground')}><Check className="size-2" strokeWidth={4} /></span>
                <span aria-hidden className={cn('flex size-3 items-center justify-center rounded-[2px] border border-muted-foreground/60', index === 1 && 'border-primary bg-primary text-primary-foreground')}><X className="size-2" strokeWidth={4} /></span>
              </span>
            </span>
          ))}
        </div>
      );
    case 'short_answer':
      return <div className="grid gap-2"><Bar width="80%" className="bg-foreground/40" /><Blank /><Blank width="60%" /></div>;
    case 'fill_blank':
      return (
        <div className="grid gap-2.5 pt-1">
          {[['22%', '30%'], ['35%', '18%'], ['15%', '40%']].map(([before, after], index) => (
            <span key={index} className="flex items-end gap-1">
              <Bar width={before} /><span aria-hidden className="block h-2.5 w-[22%] border-b-2 border-dashed border-primary/70" /><Bar width={after} />
            </span>
          ))}
        </div>
      );
    case 'reorder':
      return (
        <div className="flex items-center gap-2">
          <div className="grid flex-1 gap-1.5">
            {['55%', '80%', '40%'].map((width, index) => (
              <span key={index} className="flex items-center gap-1.5 rounded border border-dashed border-muted-foreground/50 px-1.5 py-1">
                <span aria-hidden className="w-2 text-[9px] font-bold leading-none text-muted-foreground">{[2, 3, 1][index]}</span><Bar width={width} />
              </span>
            ))}
          </div>
          <ArrowDownUp className="size-4 shrink-0 text-primary" aria-hidden />
        </div>
      );
    case 'writing':
      return <div className="grid gap-1.5"><Bar width="65%" className="bg-foreground/40" /><Blank /><Blank /><Blank /><Blank width="70%" /></div>;
    case 'matching':
      return (
        <svg viewBox="0 0 120 52" className="h-full w-full text-muted-foreground" aria-hidden>
          {[8, 26, 44].map((y) => <rect key={`l${y}`} x="2" y={y - 3} width="34" height="6" rx="3" className="fill-current opacity-30" />)}
          {[8, 26, 44].map((y) => <rect key={`r${y}`} x="84" y={y - 3} width="34" height="6" rx="3" className="fill-current opacity-30" />)}
          <g className="stroke-primary" strokeWidth="1.4" fill="none">
            <path d="M40 8 L80 44" /><path d="M40 26 L80 8" /><path d="M40 44 L80 26" />
          </g>
          {[8, 26, 44].map((y) => <circle key={`a${y}`} cx="40" cy={y} r="2" className="fill-primary" />)}
          {[8, 26, 44].map((y) => <circle key={`b${y}`} cx="80" cy={y} r="2" className="fill-primary" />)}
        </svg>
      );
    case 'table':
      return (
        <div aria-hidden className="grid grid-cols-3 overflow-hidden rounded border border-muted-foreground/50 text-[0px]">
          {Array.from({ length: 9 }, (_, cell) => (
            <span key={cell} className={cn('flex h-4 items-center border-muted-foreground/40 px-1', cell % 3 !== 2 && 'border-e', cell < 6 && 'border-b', cell < 3 && 'bg-muted-foreground/15')}>
              {cell < 3 || cell % 3 === 0 ? <Bar width="70%" /> : <Blank width="70%" />}
            </span>
          ))}
        </div>
      );
    case 'transform':
      return (
        <div className="grid gap-2.5 pt-1">
          {['45%', '35%'].map((width, index) => (
            <span key={index} className="flex items-center gap-1.5">
              <Bar width={width} /><ArrowRight className="size-3 shrink-0 text-primary rtl:rotate-180" aria-hidden /><Blank width="40%" />
            </span>
          ))}
        </div>
      );
    case 'mark':
      // A word underlined in one sentence, circled in the next.
      return (
        <div className="grid gap-2.5 pt-1">
          <span className="flex items-center gap-1"><Bar width="20%" /><span aria-hidden className="flex h-3 w-[18%] items-center border-b-[1.5px] border-primary"><Bar width="100%" /></span><Bar width="34%" /></span>
          <span className="flex items-center gap-1"><Bar width="30%" /><span aria-hidden className="flex h-3.5 w-[20%] items-center rounded-full border-[1.5px] border-primary px-1"><Bar width="100%" /></span><Bar width="22%" /></span>
          <span className="flex items-center gap-1"><Bar width="40%" /><Bar width="25%" /></span>
        </div>
      );
    case 'classify':
      // Words in a bank, sorted into two columns.
      return (
        <div className="grid gap-1.5">
          <span className="flex justify-center gap-1">
            {['16%', '22%', '14%', '20%'].map((width, index) => (
              <span key={index} aria-hidden className="flex h-3 items-center rounded-[3px] border border-muted-foreground/50 px-1" style={{ width }}><Bar width="100%" /></span>
            ))}
          </span>
          <div aria-hidden className="grid grid-cols-2 overflow-hidden rounded border border-muted-foreground/50">
            {Array.from({ length: 6 }, (_, cell) => (
              <span key={cell} className={cn('flex h-3 items-center border-muted-foreground/40 px-1', cell % 2 === 0 && 'border-e', cell < 4 && 'border-b', cell < 2 && 'bg-muted-foreground/15')}>
                {cell < 2 ? <Bar width="50%" /> : <Blank width="70%" />}
              </span>
            ))}
          </div>
        </div>
      );
    case 'label':
      // A picture with numbered points, and a line to name each one.
      return (
        <svg viewBox="0 0 120 52" className="h-full w-full text-muted-foreground" aria-hidden>
          <rect x="4" y="3" width="56" height="46" rx="3" className="fill-current opacity-15" />
          <path d="M10 42 L24 22 L34 32 L42 18 L54 42 Z" className="fill-current opacity-35" />
          <circle cx="47" cy="11" r="4" className="fill-current opacity-35" />
          {([[24, 22, 1], [42, 18, 2], [16, 38, 3]] as const).map(([x, y, number]) => (
            <g key={number}>
              <circle cx={x} cy={y} r="4.2" className="fill-background stroke-primary" strokeWidth="1.2" />
              <text x={x} y={y + 2.3} textAnchor="middle" className="fill-primary" style={{ font: '700 6px sans-serif' }}>{number}</text>
            </g>
          ))}
          {[12, 26, 40].map((y, index) => (
            <g key={y}>
              <circle cx="72" cy={y} r="3.2" className="fill-none stroke-current" strokeWidth="1" />
              <text x="72" y={y + 1.9} textAnchor="middle" className="fill-current" style={{ font: '700 5px sans-serif' }}>{index + 1}</text>
              <line x1="79" y1={y + 2} x2="116" y2={y + 2} className="stroke-current" strokeWidth="0.9" strokeDasharray="1.5 1.5" />
            </g>
          ))}
        </svg>
      );
    case 'problem':
      // The statement, then a box: operations beside the answer.
      return (
        <div className="grid gap-1.5">
          <Bar width="85%" className="bg-foreground/40" />
          <Bar width="60%" />
          <div aria-hidden className="grid h-7 grid-cols-[3fr_2fr] overflow-hidden rounded border border-muted-foreground/50">
            <span className="flex flex-col items-center gap-1 border-e border-muted-foreground/40 pt-1">
              <Bar width="45%" className="bg-primary/50" />
              <span dir="ltr" className="font-mono text-[8px] leading-none text-foreground/60">3 × 12</span>
            </span>
            <span className="flex flex-col gap-1.5 px-1.5 pt-1">
              <Bar width="70%" className="mx-auto bg-primary/50" />
              <Blank />
            </span>
          </div>
        </div>
      );
    case 'operations':
      return (
        <div aria-hidden dir="ltr" className="grid gap-1 font-mono text-[11px] font-semibold leading-tight text-foreground/70">
          <span>345 + 27 = <span className="text-primary">……</span></span>
          <span>86 × 4 = <span className="text-primary">……</span></span>
          <span>912 − 158 = <span className="text-primary">……</span></span>
        </div>
      );
    case 'figure':
      return (
        <svg viewBox="0 0 120 52" className="h-full w-full text-muted-foreground" aria-hidden>
          <g className="stroke-current opacity-25" strokeWidth="0.6">
            {Array.from({ length: 13 }, (_, index) => <line key={`v${index}`} x1={index * 10} y1="0" x2={index * 10} y2="52" />)}
            {Array.from({ length: 6 }, (_, index) => <line key={`h${index}`} x1="0" y1={index * 10 + 1} x2="120" y2={index * 10 + 1} />)}
          </g>
          <path d="M30 41 L60 11 L90 41 Z" className="stroke-primary" strokeWidth="1.6" fill="none" />
          <path d="M60 11 L60 41" className="stroke-primary" strokeWidth="1.2" strokeDasharray="3 2" />
        </svg>
      );
    case 'chart':
      return (
        <svg viewBox="0 0 120 52" className="h-full w-full text-muted-foreground" aria-hidden>
          <path d="M8 2 L8 48 L116 48" className="stroke-current opacity-60" strokeWidth="1" fill="none" />
          {[[18, 30], [40, 16], [62, 38], [84, 24]].map(([x, height]) => (
            <rect key={x} x={x} y={48 - height} width="14" height={height} className="fill-primary opacity-70" />
          ))}
          <rect x="102" y="20" width="10" height="28" className="stroke-primary" strokeDasharray="2 2" fill="none" />
        </svg>
      );
  }
}

function TypeCard({ type, text, onClick }: { type: ExamQuestionType; text: Text; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="group grid content-start gap-2 rounded-xl border p-2.5 text-start transition-colors hover:border-primary hover:bg-primary/5 focus-visible:border-primary focus-visible:outline-none">
      <span className="flex h-[4.5rem] flex-col justify-center rounded-lg bg-muted/50 px-3 py-2 transition-colors group-hover:bg-background">
        <TypeSketch type={type} />
      </span>
      <span className="px-0.5 text-sm font-semibold">{text(`examPaper.types.${type}`)}</span>
      <span className="px-0.5 text-xs leading-snug text-muted-foreground">{text(`examPaper.typePicker.descriptions.${type}`)}</span>
    </button>
  );
}

/** The reading text, among the question cards: a title over a few lines of text. */
function TextCard({ text, onClick }: { text: Text; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="group grid content-start gap-2 rounded-xl border border-primary/40 bg-primary/5 p-2.5 text-start transition-colors hover:border-primary hover:bg-primary/10 focus-visible:border-primary focus-visible:outline-none">
      <span className="flex h-[4.5rem] flex-col justify-center gap-1.5 rounded-lg bg-background/70 px-3 py-2">
        <Bar width="40%" className="mx-auto h-1.5 bg-foreground/60" />
        <Bar width="100%" />
        <Bar width="92%" />
        <Bar width="70%" />
      </span>
      <span className="flex items-center gap-1.5 px-0.5 text-sm font-semibold"><BookOpenText className="size-4 text-primary" aria-hidden />{text('examPaper.text.title')}</span>
      <span className="px-0.5 text-xs leading-snug text-muted-foreground">{text('examPaper.text.cardHint')}</span>
    </button>
  );
}

/** The templates teachers use most, whatever the subject. */
const COMMON_TYPES: readonly ExamQuestionType[] = ['short_answer', 'mcq', 'true_false', 'fill_blank', 'matching', 'writing', 'operations', 'table', 'label'];

/**
 * Adding a question: each type as a card showing how it looks on the paper,
 * so a teacher picks by sight rather than by name. The common ones come
 * first, then « Autres modèles », a mathematics paper's own types ahead there.
 * The dialog speaks the part's language, and runs in its direction, as the
 * rest of the part does: an Arabic part's picker reads right to left, its
 * first card at the top right. With `bank`, a second tab offers the
 * questions saved to the bank (BankBrowser).
 */
export function QuestionTypesDialog({ open, partName, math, selected = false, onClose, onCancel, onType, onText, bank, fromBank = false }: {
  open: boolean;
  /** The part the question goes into, as the teacher named it. */
  partName: string;
  /** A mathematics paper. */
  math: boolean;
  /** Words are selected on the paper: the type chosen takes them as its instruction, once its preview is confirmed. */
  selected?: boolean;
  onClose: () => void;
  onCancel?: () => void;
  onType: (type: ExamQuestionType) => void;
  /** Given while the paper has no reading text: its card comes first, and adds it above the questions. */
  onText?: () => void;
  /** The question bank, as a second tab. */
  bank?: ReactNode;
  /** Opened on the bank's tab. */
  fromBank?: boolean;
}) {
  // The dialog is a portal: it takes the part's direction from here, not from the page.
  const { t: text, words } = usePartTranslation();
  const choose = (type: ExamQuestionType) => { onClose(); onType(type); };
  const isMath = (type: ExamQuestionType) => MATH_QUESTION_TYPES.includes(type);
  const others = EXAM_QUESTION_TYPE_VALUES.filter((type) => !COMMON_TYPES.includes(type)).sort((a, b) => (Number(isMath(b)) - Number(isMath(a))) * (math ? 1 : -1));
  const [tab, setTab] = useState<'types' | 'bank'>(fromBank ? 'bank' : 'types');
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) { onClose(); onCancel?.(); } }}>
      {/* A set height, not only a maximum: the cards' scroll area sizes itself from
          the dialog's height, and under a maximum alone it grows to all its cards
          and the dialog cuts off those below its edge. */}
      <DialogContent {...words} className="flex h-[90dvh] max-w-3xl flex-col gap-3 overflow-hidden">
        <DialogHeader className="flex-row flex-wrap items-center gap-x-3 gap-y-1 pe-8 text-start">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ListPlus className="size-5" /></span>
          <DialogTitle>{text(bank && tab === 'bank' ? 'examPaper.reuse.insert' : 'examPaper.part.addQuestion')}</DialogTitle>
          {/* The part's name keeps its own direction inside the sentence: an Arabic title in a French interface. */}
          {bank && tab === 'bank' ? <DialogDescription className="w-full">{text('examPaper.reuse.insertLead')}</DialogDescription> : (
            <DialogDescription className="ms-auto truncate font-medium text-foreground">
              {text('examPaper.typePicker.inPart', { part: `\u2068${partName}\u2069` })}
            </DialogDescription>
          )}
        </DialogHeader>
        {bank && (
          <PanelTabs<'types' | 'bank'> value={tab} onValue={setTab}
            options={[{ value: 'types', label: text('examPaper.bank.tabNew') }, { value: 'bank', label: text('examPaper.bank.tabBank') }]} />
        )}
        {bank && tab === 'bank' ? bank : (
        <NajmScroll axis="y" autoHide="leave" className="-mx-1 min-h-0 flex-1">
          <div className="grid gap-3 px-1 pb-1">
            {selected && <p role="status" className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">{text('examPaper.typePicker.selected')}</p>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {onText && <TextCard text={text} onClick={() => { onClose(); onText(); }} />}
              {COMMON_TYPES.map((type) => <TypeCard key={type} type={type} text={text} onClick={() => choose(type)} />)}
            </div>
            <h4 className="text-xs font-semibold text-muted-foreground">{text('examPaper.part.otherTypes')}</h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {others.map((type) => <TypeCard key={type} type={type} text={text} onClick={() => choose(type)} />)}
            </div>
          </div>
        </NajmScroll>
        )}
      </DialogContent>
    </Dialog>
  );
}
