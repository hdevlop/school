'use client';

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, BookmarkPlus, BookOpenText, ImageIcon, Info, Lock, MoreHorizontal, Plus, Search } from 'lucide-react';
import {
  Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuTrigger, NajmScroll, NButton, SegmentedControl, Switch, toast, useMediaQuery,
} from 'najm-kit';
import {
  EXAM_BANK_LIMITS, examBankTitle,
  type ExamBankEntry, type ExamBankSave, type ExamBankSummary, type ExamPaper, type ExamPaperLanguage, type ExamPaperPart, type ExamPaperQuestion,
} from '@sms/contracts';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { questionNumbers } from '../config/examPaperModel';
import { sheetWidthPx } from '../config/paperPage';
import { isLookOnly, wholeExercise } from '../config/paperReuse';
import { usePartTranslation } from './partLanguage';
import { TextField } from './paperFields';
import { PaperPreview, PaperSample } from './PaperPreview';
import { useBankList, useBankMutations, useBankQuestion } from '../hooks/useQuestionBank';

/**
 * What a question saved from this paper is filed under, and what the bank
 * first shows here: the exam's subject and class, the part's language.
 */
export type BankContext = {
  subjectId: string | null;
  subjectName: string;
  /** The exam's class, by name (« CE1 »). */
  level: string;
  language: ExamPaperLanguage;
};

export const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

/** Kept on this device, each account's own: whether the teacher last shared a question, an exercise or an extract. */
const shareKey = (account: string) => `sms.examPaper.bankShared.${account}`;

/** Private until the teacher shares once: then what they chose last, on this device. */
function readShareChoice(account: string) {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(shareKey(account)) === '1';
  } catch {
    return false;
  }
}

function keepShareChoice(account: string, shared: boolean) {
  try {
    window.localStorage.setItem(shareKey(account), shared ? '1' : '0');
  } catch {
    // Storage refused: the next save starts private again.
  }
}

/** How a part from the bank takes its reading text when the paper has one already. */
export type BankTextChoice = 'keep' | 'replace';

/**
 * Saving to the bank, under the paper's filing and the teacher's sharing
 * choice, which their next save starts from. Without `remember`, it starts
 * private and the choice is this save's alone.
 */
export function useBankSave(context: BankContext, { remember = true }: { remember?: boolean } = {}) {
  const { t } = usePartTranslation();
  const { save } = useBankMutations();
  const { accountScope } = useAcademicYearScope();
  const [shared, setShared] = useState(() => remember && readShareChoice(accountScope));
  /** Whether it was saved; a refusal is told, and the dialog stays with what was chosen. */
  const submit = async (content: Pick<ExamBankSave, 'question' | 'exercise' | 'selection' | 'template'>, title: string, done: string) => {
    try {
      await save.mutateAsync({ ...content, title: title.trim(), subjectId: context.subjectId, level: context.level, language: context.language, shared });
      if (remember) keepShareChoice(accountScope, shared);
      toast.success(done);
      return true;
    } catch (error) {
      toast.error(failure(error, t('examPaper.bank.saveFailed')));
      return false;
    }
  };
  return { shared, setShared, submit, saving: save.isPending };
}

/** What every save to the bank asks: a title, where it is filed, and whether colleagues see it. */
export function BankSaveFields({ title, onTitle, context, shared, onShared, autoFocus }: {
  title: string; onTitle: (title: string) => void; context: BankContext; shared: boolean; onShared: (shared: boolean) => void; autoFocus?: boolean;
}) {
  const { t } = usePartTranslation();
  const id = useId();
  const filed = [context.subjectName, context.level, t(`languages.${context.language}`)].filter(Boolean).join(' · ');
  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{t('examPaper.bank.title')}</label>
        <TextField id={id} value={title} maxLength={EXAM_BANK_LIMITS.title} autoFocus={autoFocus} onChange={(event) => onTitle(event.target.value)} />
        {filed && <p className="text-xs text-muted-foreground">{t('examPaper.bank.filed', { place: filed })}</p>}
      </div>
      <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5">
        <span className="grid gap-0.5">
          <span className="text-sm font-medium">{t('examPaper.bank.shared')}</span>
          <span className="text-xs text-muted-foreground">{t(shared ? 'examPaper.bank.sharedHint' : 'examPaper.bank.privateHint')}</span>
        </span>
        <Switch checked={shared} onCheckedChange={onShared} className="mt-0.5" />
      </label>
    </>
  );
}

/**
 * Saving to the bank: the open question, or its whole part (« exercice »)
 * with its free writing, the reading text with it when its questions are
 * about it. A title (the question's first line, or the part's title, to
 * change), and whether colleagues see it. Filed under the exam's subject and
 * class and the part's language, which the bank then filters by.
 */
export function SaveToBankDialog({ question, part, paper, context, onClose }: {
  question: ExamPaperQuestion;
  /** The question's part: saved whole when the teacher chooses. */
  part: ExamPaperPart;
  /** The paper: its reading text is offered with the part, and the part's free writing goes with it. */
  paper: ExamPaper;
  context: BankContext;
  onClose: () => void;
}) {
  const { t, words } = usePartTranslation();
  const textId = useId();
  const [kind, setKind] = useState<'question' | 'exercise'>('question');
  const defaultTitle = (of: typeof kind) => (of === 'exercise'
    ? examBankTitle(part.title) || examBankTitle(part.questions[0]?.prompt ?? '')
    : examBankTitle(question.prompt)) || t(`examPaper.types.${question.type}`);
  const [title, setTitle] = useState(() => defaultTitle('question'));
  // The title follows the choice until the teacher types one of their own.
  const [titled, setTitled] = useState(false);
  const [withText, setWithText] = useState(false);
  const { shared, setShared, submit: save, saving } = useBankSave(context);
  const hasWriting = paper.freeBlocks?.some((block) => block.partId === part.id);
  const offersPart = hasWriting || part.questions.length > 1;
  const offersText = !paper.text.none && Boolean(paper.text.body.trim());
  const choose = (next: typeof kind) => {
    setKind(next);
    if (!titled) setTitle(defaultTitle(next));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    const content = kind === 'exercise' ? { exercise: wholeExercise(paper, part, withText && offersText ? paper.text : null) } : { question };
    if (await save(content, title, t('examPaper.bank.savedToast'))) onClose();
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent {...words} className="max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader className="flex-row items-center gap-3 text-start">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><BookmarkPlus className="size-5" /></span>
            <div className="grid gap-1">
              <DialogTitle>{t('examPaper.bank.save')}</DialogTitle>
              <DialogDescription>{t(hasWriting && kind === 'question' ? 'examPaper.writing.bank' : 'examPaper.bank.saveLead')}</DialogDescription>
            </div>
          </DialogHeader>
          {offersPart && (
            <SegmentedControl<typeof kind>
              className="flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-2 [&_button]:text-xs"
              value={kind}
              ariaLabel={t('examPaper.bank.scope')}
              options={[
                { value: 'question', label: t('examPaper.bank.scopeQuestion') },
                { value: 'exercise', label: t('examPaper.bank.scopeExercise', { count: part.questions.length }) },
              ]}
              onChange={choose}
            />
          )}
          {kind === 'exercise' && offersText && (
            <label htmlFor={textId} className="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5">
              <Checkbox id={textId} checked={withText} onCheckedChange={(checked) => setWithText(checked === true)} className="mt-0.5" />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{t('examPaper.bank.withText')}</span>
                <span className="text-xs text-muted-foreground">{t('examPaper.bank.withTextHint')}</span>
              </span>
            </label>
          )}
          <BankSaveFields title={title} onTitle={(next) => { setTitle(next); setTitled(true); }} context={context} shared={shared} onShared={setShared} autoFocus />
          <DialogFooter className="gap-2">
            <NButton type="button" variant="outline" autoLoading={false} onClick={onClose} disabled={saving}>{t('examPaper.publish.back')}</NButton>
            <NButton type="submit" loading={saving} disabled={!title.trim()}>
              <BookmarkPlus className="size-4" aria-hidden />{t('examPaper.bank.confirmSave')}
            </NButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A filter of the bank's list: pressed while it narrows it. */
function FilterChip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick}
      className="h-7 max-w-[12rem] shrink-0 truncate rounded-full border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">
      {label}
    </button>
  );
}

/** What was saved, in a word: the question's type, a part and its questions, writing, a template. */
function useKindLabel() {
  const { t } = usePartTranslation();
  return (item: ExamBankSummary) => {
    if (item.kind === 'selection') return t('examPaper.bank.selectionKind');
    if (item.kind === 'template') return item.questionCount ? t('examPaper.templates.questionCount', { count: item.questionCount }) : null;
    if (item.kind === 'exercise') return item.questionCount ? t('examPaper.bank.partCount', { count: item.questionCount }) : t('examPaper.bank.partKind');
    return item.type ? t(`examPaper.typeShort.${item.type}`) : null;
  };
}

/** A saved question in the list: its title and points, its first words, what kind it is and whose. */
function BankItem({ item, chosen, onChoose }: { item: ExamBankSummary; chosen: boolean; onChoose: () => void }) {
  const { t } = usePartTranslation();
  const kind = useKindLabel()(item);
  return (
    <button type="button" aria-pressed={chosen} onClick={onChoose}
      className="grid w-full gap-1 rounded-lg border bg-card p-2.5 text-start hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/5">
      <span className="flex items-start gap-2">
        <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title}</span>
        {(item.points > 0 || item.kind === 'question') && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.pointsShort', { count: item.points })}</span>}
      </span>
      {item.excerpt && <span dir="auto" className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{item.excerpt}</span>}
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
        {kind && <span className={item.kind === 'question' || item.kind === 'template' ? undefined : 'font-semibold text-primary'}>{kind} ·</span>}
        {item.level && <span>{item.level} ·</span>}
        <span>{item.mine ? t('examPaper.bank.me') : item.author ?? t('examPaper.bank.colleague')}</span>
        {item.withText && <BookOpenText className="size-3" aria-label={t('examPaper.bank.withTextBadge')} />}
        {item.hasPicture && <ImageIcon className="size-3" aria-label={t('examPaper.bank.withPicture')} />}
        {!item.shared && <Lock className="size-3" aria-label={t('examPaper.bank.privateBadge')} />}
      </span>
    </button>
  );
}

const TEMPLATE_ZOOM = 0.7;
const TEMPLATE_PADDING_PX = 26;

/** A template as its pages print, its size, margins and running lines with them, as wide as the pane lets it. */
function TemplatePages({ template }: { template: ExamPaper }) {
  const [zoom, setZoom] = useState(TEMPLATE_ZOOM);
  const numbers = useMemo(() => questionNumbers(template), [template]);
  const sheetWidth = sheetWidthPx(template.header);
  const box = useCallback((pane: HTMLDivElement | null) => {
    if (!pane) return;
    const observer = new ResizeObserver(() => setZoom(Math.min(TEMPLATE_ZOOM, Math.max(0.2, (pane.clientWidth - TEMPLATE_PADDING_PX) / sheetWidth))));
    observer.observe(pane);
    return () => observer.disconnect();
  }, [sheetWidth]);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/70 p-3">
      <div className="relative mx-auto w-fit">
        <PaperPreview paper={template} numbers={numbers} activeQuestionId={null} showKey={false} logo={null} ministry={null} emptyText="" style={{ zoom }} />
      </div>
    </div>
  );
}

/** The chosen question as it prints, what one may do with it, and the way onto the paper. */
function BankPreview({ entry, paperHasText, onInsert, onRemoved, onBack }: {
  entry: ExamBankEntry;
  /** The paper has a reading text of its own: a part bringing another asks which one stays. */
  paperHasText: boolean;
  onInsert: (entry: ExamBankEntry, text?: BankTextChoice) => void;
  onRemoved: () => void;
  /** On a phone, back to the list the preview took the place of. */
  onBack?: () => void;
}) {
  const { t } = usePartTranslation();
  const kind = useKindLabel()(entry);
  const own = entry.kind === 'template' ? 'examPaper.templates' : 'examPaper.bank';
  const { change, remove } = useBankMutations();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const busy = change.isPending || remove.isPending;

  const rename = async () => {
    const title = renaming?.trim();
    if (!title) return;
    try {
      await change.mutateAsync({ id: entry.id, title });
      setRenaming(null);
    } catch (error) { toast.error(failure(error, t('examPaper.bank.changeFailed'))); }
  };
  const share = async (shared: boolean) => {
    try {
      await change.mutateAsync({ id: entry.id, shared });
      toast.success(t(shared ? 'examPaper.bank.nowShared' : 'examPaper.bank.nowPrivate'));
    } catch (error) { toast.error(failure(error, t('examPaper.bank.changeFailed'))); }
  };
  const confirmRemove = async () => {
    try {
      await remove.mutateAsync(entry.id);
      toast.success(t(`${own}.removedToast`));
      onRemoved();
    } catch (error) { toast.error(failure(error, t('examPaper.bank.changeFailed'))); }
  };

  const meta = [
    entry.kind === 'question' ? null : kind,
    entry.subject ? entry.subject.name : null,
    entry.level || null,
    entry.mine ? t('examPaper.bank.me') : entry.author ?? t('examPaper.bank.colleague'),
    t(entry.shared ? 'examPaper.bank.sharedBadge' : 'examPaper.bank.privateBadge'),
    entry.uses > 0 ? t('examPaper.bank.usedTimes', { count: entry.uses }) : null,
  ].filter(Boolean).join(' · ');
  const clash = paperHasText && Boolean(entry.exercise?.text?.body.trim());
  // A question alone shows as a part of one, untitled; an exercise as its part, its reading text above it.
  const part = entry.exercise?.part ?? { id: 'sample', title: '', planned: 0, questions: entry.question ? [entry.question] : [] };
  const blocks = entry.exercise?.blocks ?? entry.selection?.blocks;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-1.5">
        {onBack && (
          <button type="button" onClick={onBack} aria-label={t('examPaper.bank.backToList')}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          </button>
        )}
        {renaming !== null ? (
          <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); void rename(); }}>
            <TextField value={renaming} maxLength={EXAM_BANK_LIMITS.title} autoFocus aria-label={t('examPaper.bank.title')}
              onChange={(event) => setRenaming(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setRenaming(null); } }} />
            <NButton type="submit" size="sm" loading={change.isPending} disabled={!renaming.trim()}>{t('examPaper.bank.confirmSave')}</NButton>
          </form>
        ) : (
          <h3 dir="auto" className="min-w-0 flex-1 truncate text-sm font-semibold">{entry.title}</h3>
        )}
        {entry.canChange && renaming === null && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button type="button" disabled={busy} aria-label={t('examPaper.bank.options')}
                className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted data-[state=open]:bg-muted">
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setRenaming(entry.title)}>{t('examPaper.bank.rename')}</DropdownMenuItem>
              {entry.mine && (
                <DropdownMenuItem onSelect={() => void share(!entry.shared)}>
                  {t(entry.shared ? 'examPaper.bank.unshare' : 'examPaper.bank.shared')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(true)}>{t(`${own}.remove`)}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <p className="shrink-0 text-xs text-muted-foreground">{meta}</p>
      {removing && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">{t(`${own}.removeConfirm`, { title: entry.title })}</span>
          <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => setRemoving(false)} disabled={remove.isPending}>{t('examPaper.publish.back')}</NButton>
          <NButton type="button" size="sm" variant="destructive" loading={remove.isPending} onClick={() => void confirmRemove()}>{t(`${own}.remove`)}</NButton>
        </div>
      )}
      {/* As it prints, at the paper's size: wider than the pane, it scrolls rather than squeezing a table. */}
      {entry.template ? (
        <>
          {isLookOnly(entry.template) && <p className="shrink-0 text-xs text-muted-foreground">{t('examPaper.templates.lookHint')}</p>}
          <TemplatePages template={entry.template} />
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
          <div className="[zoom:0.8]"><PaperSample part={part} text={entry.exercise?.text ?? null} blocks={blocks} language={entry.language} /></div>
        </div>
      )}
      {/* A paper prints one reading text: the part's questions are about its own, so the teacher says which one stays. */}
      {clash ? (
        <div className="grid shrink-0 gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />{t('examPaper.bank.textClash')}</p>
          <NButton type="button" className="w-full" autoLoading={false} onClick={() => onInsert(entry, 'replace')}>
            <BookOpenText className="size-4" aria-hidden />{t('examPaper.bank.insertWithText')}
          </NButton>
          <NButton type="button" variant="outline" className="w-full" autoLoading={false} onClick={() => onInsert(entry, 'keep')}>
            <Plus className="size-4" aria-hidden />{t('examPaper.bank.insertKeepText')}
          </NButton>
        </div>
      ) : (
        <NButton type="button" className="w-full shrink-0" autoLoading={false} onClick={() => onInsert(entry)}>
          {entry.kind !== 'template' && <Plus className="size-4" aria-hidden />}
          {t(entry.kind === 'template' ? 'examPaper.templates.use' : entry.kind === 'exercise' ? 'examPaper.bank.insertExercise' : 'examPaper.bank.insert')}
        </NButton>
      )}
    </div>
  );
}

/** What was typed, once the teacher stops typing for a moment: a search a keystroke at a time would ask the server at each. */
function useSettled(value: string, delay = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * The insert dialog's bank: the questions and parts one saved and the ones
 * colleagues shared, first those of this paper's subject, class and language,
 * each filter a chip to take off, newest or most used first. One chosen shows
 * as it prints; Insert puts a copy on the paper (a part as a new part). On a
 * phone, the preview takes the list's place. With `templates`, the papers
 * saved to start others from instead: all of them first, as they are few.
 */
export function BankBrowser({ context, paperHasText, templates = false, onInsert }: {
  context: BankContext;
  /** The paper has a reading text of its own (see BankPreview). */
  paperHasText: boolean;
  templates?: boolean;
  onInsert: (entry: ExamBankEntry, text?: BankTextChoice) => void;
}) {
  const { t } = usePartTranslation();
  const own = templates ? 'examPaper.templates' : 'examPaper.bank';
  const wide = useMediaQuery('(min-width: 640px)');
  const [typed, setTyped] = useState('');
  const search = useSettled(typed.trim());
  const [bySubject, setBySubject] = useState(!templates && Boolean(context.subjectId));
  const [byLevel, setByLevel] = useState(!templates && Boolean(context.level));
  const [byLanguage, setByLanguage] = useState(!templates);
  const [mine, setMine] = useState(false);
  const [mostUsed, setMostUsed] = useState(false);
  const narrowed = (bySubject && Boolean(context.subjectId)) || (byLevel && Boolean(context.level)) || byLanguage || mine || Boolean(search);
  const list = useBankList({
    subjectId: bySubject ? context.subjectId ?? undefined : undefined,
    level: byLevel ? context.level || undefined : undefined,
    language: byLanguage ? context.language : undefined,
    q: search || undefined,
    mine: mine || undefined,
    sort: mostUsed ? 'used' : undefined,
    kind: templates ? 'template' : undefined,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const entry = useBankQuestion(chosen);
  const items = list.data ?? [];
  const widen = () => { setBySubject(false); setByLevel(false); setByLanguage(false); setMine(false); setTyped(''); };

  const listPane = (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="relative shrink-0">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <TextField type="search" value={typed} maxLength={EXAM_BANK_LIMITS.search} placeholder={t(`${own}.search`)} aria-label={t(`${own}.search`)}
          className="ps-8" onChange={(event) => setTyped(event.target.value)} />
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label={t('examPaper.bank.filters')}>
        {context.subjectId && context.subjectName && <FilterChip label={context.subjectName} pressed={bySubject} onClick={() => setBySubject(!bySubject)} />}
        {context.level && <FilterChip label={context.level} pressed={byLevel} onClick={() => setByLevel(!byLevel)} />}
        <FilterChip label={t(`languages.${context.language}`)} pressed={byLanguage} onClick={() => setByLanguage(!byLanguage)} />
        <FilterChip label={t(`${own}.mine`)} pressed={mine} onClick={() => setMine(!mine)} />
        <FilterChip label={t(`${own}.mostUsed`)} pressed={mostUsed} onClick={() => setMostUsed(!mostUsed)} />
      </div>
      <NajmScroll axis="y" autoHide="leave" className="-mx-1 min-h-0 flex-1">
        <div className="grid gap-1.5 px-1 pb-1" aria-busy={list.isFetching}>
          {list.isPending ? (
            Array.from({ length: 4 }, (_, index) => <div key={index} className="h-[4.5rem] animate-pulse rounded-lg bg-muted" />)
          ) : list.isError && !list.data ? (
            <div className="grid justify-items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              {t('examPaper.bank.loadFailed')}
              <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => void list.refetch()}>{t('common.feedback.retryLabel')}</NButton>
            </div>
          ) : items.length === 0 ? (
            <div className="grid justify-items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              {t(`${own}.${narrowed ? 'noMatch' : 'empty'}`)}
              {narrowed && <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={widen}>{t(`${own}.widen`)}</NButton>}
            </div>
          ) : (
            <>
              {items.map((item) => <BankItem key={item.id} item={item} chosen={item.id === chosen} onChoose={() => setChosen(item.id)} />)}
              {items.length >= EXAM_BANK_LIMITS.list && <p className="px-1 text-xs text-muted-foreground">{t('examPaper.bank.limit', { count: EXAM_BANK_LIMITS.list })}</p>}
            </>
          )}
        </div>
      </NajmScroll>
    </div>
  );

  const previewPane = entry.data && entry.data.id === chosen ? (
    <BankPreview entry={entry.data} paperHasText={paperHasText} onInsert={onInsert} onRemoved={() => setChosen(null)} onBack={wide ? undefined : () => setChosen(null)} />
  ) : (
    <div className="flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
      {chosen && entry.isError ? t('examPaper.bank.loadFailed') : chosen ? <span className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" aria-label={t('examPaper.bank.loading')} /> : t(`${own}.pick`)}
    </div>
  );

  if (!wide) return <div className="flex min-h-0 flex-1 flex-col">{chosen ? previewPane : listPane}</div>;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3">
      <div className="flex min-h-0 flex-col">{listPane}</div>
      <div className="flex min-h-0 flex-col">{previewPane}</div>
    </div>
  );
}
