'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { ArrowLeft, BookmarkPlus, BookOpenText, ImageIcon, Info, Lock, MoreHorizontal, Plus, Search } from 'lucide-react';
import {
  Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuTrigger, NajmScroll, NButton, SegmentedControl, Switch, toast, useMediaQuery,
} from 'najm-kit';
import {
  EXAM_BANK_LIMITS, examBankTitle,
  type ExamBankEntry, type ExamBankKind, type ExamBankSummary, type ExamPaperLanguage, type ExamPaperPart, type ExamPaperQuestion, type ExamPaperText,
} from '@sms/contracts';
import { usePartTranslation } from './partLanguage';
import { TextField } from './paperFields';
import { PaperSample } from './PaperPreview';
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

const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

/** Kept on this device: whether the teacher last shared what they saved. */
const SHARE_KEY = 'sms.examPaper.bankShared';

/** Private until the teacher shares once: then what they chose last, on this device. */
function readShareChoice() {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SHARE_KEY) === '1';
  } catch {
    return false;
  }
}

function keepShareChoice(shared: boolean) {
  try {
    window.localStorage.setItem(SHARE_KEY, shared ? '1' : '0');
  } catch {
    // Storage refused: the next save starts private again.
  }
}

/** How a part from the bank takes its reading text when the paper has one already. */
export type BankTextChoice = 'keep' | 'replace';

/**
 * Saving to the bank: the open question, or its whole part (« exercice »),
 * the reading text with it when its questions are about it. A title (the
 * question's first line, or the part's title, to change), and whether
 * colleagues see it. Filed under the exam's subject and class and the part's
 * language, which the bank then filters by.
 */
export function SaveToBankDialog({ question, part, hasWriting, paperText, context, onClose }: {
  question: ExamPaperQuestion;
  /** The question's part: saved whole when the teacher chooses. */
  part: ExamPaperPart;
  hasWriting?: boolean;
  /** The paper's reading text: offered with the part when the paper has one. */
  paperText: ExamPaperText;
  context: BankContext;
  onClose: () => void;
}) {
  const { t, words } = usePartTranslation();
  const id = useId();
  const textId = useId();
  const [kind, setKind] = useState<ExamBankKind>('question');
  const defaultTitle = (of: ExamBankKind) => (of === 'exercise'
    ? examBankTitle(part.title) || examBankTitle(part.questions[0]?.prompt ?? '')
    : examBankTitle(question.prompt)) || t(`examPaper.types.${question.type}`);
  const [title, setTitle] = useState(() => defaultTitle('question'));
  // The title follows the choice until the teacher types one of their own.
  const [titled, setTitled] = useState(false);
  const [withText, setWithText] = useState(false);
  const [shared, setShared] = useState(readShareChoice);
  const { save } = useBankMutations();
  const filed = [context.subjectName, context.level, t(`languages.${context.language}`)].filter(Boolean).join(' · ');
  const offersPart = !hasWriting && part.questions.length > 1;
  const offersText = !paperText.none && Boolean(paperText.body.trim());
  const choose = (next: ExamBankKind) => {
    setKind(next);
    if (!titled) setTitle(defaultTitle(next));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    const content = kind === 'exercise' ? { exercise: { part, text: withText && offersText ? paperText : null } } : { question };
    try {
      await save.mutateAsync({ ...content, title: title.trim(), subjectId: context.subjectId, level: context.level, language: context.language, shared });
      keepShareChoice(shared);
      toast.success(t('examPaper.bank.savedToast'));
      onClose();
    } catch (error) {
      toast.error(failure(error, t('examPaper.bank.saveFailed')));
    }
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !save.isPending) onClose(); }}>
      <DialogContent {...words} className="max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader className="flex-row items-center gap-3 text-start">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><BookmarkPlus className="size-5" /></span>
            <div className="grid gap-1">
              <DialogTitle>{t('examPaper.bank.save')}</DialogTitle>
              <DialogDescription>{t(hasWriting ? 'examPaper.writing.bank' : 'examPaper.bank.saveLead')}</DialogDescription>
            </div>
          </DialogHeader>
          {offersPart && (
            <SegmentedControl<ExamBankKind>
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
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{t('examPaper.bank.title')}</label>
            <TextField id={id} value={title} maxLength={EXAM_BANK_LIMITS.title} autoFocus
              onChange={(event) => { setTitle(event.target.value); setTitled(true); }} />
            {filed && <p className="text-xs text-muted-foreground">{t('examPaper.bank.filed', { place: filed })}</p>}
          </div>
          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5">
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{t('examPaper.bank.shared')}</span>
              <span className="text-xs text-muted-foreground">{t(shared ? 'examPaper.bank.sharedHint' : 'examPaper.bank.privateHint')}</span>
            </span>
            <Switch checked={shared} onCheckedChange={setShared} className="mt-0.5" />
          </label>
          <DialogFooter className="gap-2">
            <NButton type="button" variant="outline" autoLoading={false} onClick={onClose} disabled={save.isPending}>{t('examPaper.publish.back')}</NButton>
            <NButton type="submit" loading={save.isPending} disabled={!title.trim()}>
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

/** A saved question in the list: its title and points, its first words, what kind it is and whose. */
function BankItem({ item, chosen, onChoose }: { item: ExamBankSummary; chosen: boolean; onChoose: () => void }) {
  const { t } = usePartTranslation();
  return (
    <button type="button" aria-pressed={chosen} onClick={onChoose}
      className="grid w-full gap-1 rounded-lg border bg-card p-2.5 text-start hover:border-primary/50 aria-pressed:border-primary aria-pressed:bg-primary/5">
      <span className="flex items-start gap-2">
        <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.pointsShort', { count: item.points })}</span>
      </span>
      {item.excerpt && <span dir="auto" className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{item.excerpt}</span>}
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
        <span className={item.kind === 'exercise' ? 'font-semibold text-primary' : undefined}>
          {item.kind === 'exercise' ? t('examPaper.bank.partCount', { count: item.questionCount }) : t(`examPaper.typeShort.${item.type}`)}
        </span>
        {item.level && <span>· {item.level}</span>}
        <span>· {item.mine ? t('examPaper.bank.me') : item.author ?? t('examPaper.bank.colleague')}</span>
        {item.withText && <BookOpenText className="size-3" aria-label={t('examPaper.bank.withTextBadge')} />}
        {item.hasPicture && <ImageIcon className="size-3" aria-label={t('examPaper.bank.withPicture')} />}
        {!item.shared && <Lock className="size-3" aria-label={t('examPaper.bank.privateBadge')} />}
      </span>
    </button>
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
      toast.success(t('examPaper.bank.removedToast'));
      onRemoved();
    } catch (error) { toast.error(failure(error, t('examPaper.bank.changeFailed'))); }
  };

  const meta = [
    entry.kind === 'exercise' ? t('examPaper.bank.partCount', { count: entry.questionCount }) : null,
    entry.subject ? entry.subject.name : null,
    entry.level || null,
    entry.mine ? t('examPaper.bank.me') : entry.author ?? t('examPaper.bank.colleague'),
    t(entry.shared ? 'examPaper.bank.sharedBadge' : 'examPaper.bank.privateBadge'),
    entry.uses > 0 ? t('examPaper.bank.usedTimes', { count: entry.uses }) : null,
  ].filter(Boolean).join(' · ');
  const clash = paperHasText && Boolean(entry.exercise?.text?.body.trim());
  // A question alone shows as a part of one, untitled; an exercise as its part, its reading text above it.
  const part = entry.exercise?.part ?? { id: 'sample', title: '', planned: 0, questions: entry.question ? [entry.question] : [] };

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
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(true)}>{t('examPaper.bank.remove')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <p className="shrink-0 text-xs text-muted-foreground">{meta}</p>
      {removing && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">{t('examPaper.bank.removeConfirm', { title: entry.title })}</span>
          <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={() => setRemoving(false)} disabled={remove.isPending}>{t('examPaper.publish.back')}</NButton>
          <NButton type="button" size="sm" variant="destructive" loading={remove.isPending} onClick={() => void confirmRemove()}>{t('examPaper.bank.remove')}</NButton>
        </div>
      )}
      {/* As it prints, at the paper's size: wider than the pane, it scrolls rather than squeezing a table. */}
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
        <div className="[zoom:0.8]"><PaperSample part={part} text={entry.exercise?.text ?? null} language={entry.language} /></div>
      </div>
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
          <Plus className="size-4" aria-hidden />{t(entry.kind === 'exercise' ? 'examPaper.bank.insertExercise' : 'examPaper.bank.insert')}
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
 * phone, the preview takes the list's place.
 */
export function BankBrowser({ context, paperHasText, onInsert }: {
  context: BankContext;
  /** The paper has a reading text of its own (see BankPreview). */
  paperHasText: boolean;
  onInsert: (entry: ExamBankEntry, text?: BankTextChoice) => void;
}) {
  const { t } = usePartTranslation();
  const wide = useMediaQuery('(min-width: 640px)');
  const [typed, setTyped] = useState('');
  const search = useSettled(typed.trim());
  const [bySubject, setBySubject] = useState(Boolean(context.subjectId));
  const [byLevel, setByLevel] = useState(Boolean(context.level));
  const [byLanguage, setByLanguage] = useState(true);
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
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const entry = useBankQuestion(chosen);
  const items = list.data ?? [];
  const widen = () => { setBySubject(false); setByLevel(false); setByLanguage(false); setMine(false); setTyped(''); };

  const listPane = (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="relative shrink-0">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <TextField type="search" value={typed} maxLength={EXAM_BANK_LIMITS.search} placeholder={t('examPaper.bank.search')} aria-label={t('examPaper.bank.search')}
          className="ps-8" onChange={(event) => setTyped(event.target.value)} />
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label={t('examPaper.bank.filters')}>
        {context.subjectId && context.subjectName && <FilterChip label={context.subjectName} pressed={bySubject} onClick={() => setBySubject(!bySubject)} />}
        {context.level && <FilterChip label={context.level} pressed={byLevel} onClick={() => setByLevel(!byLevel)} />}
        <FilterChip label={t(`languages.${context.language}`)} pressed={byLanguage} onClick={() => setByLanguage(!byLanguage)} />
        <FilterChip label={t('examPaper.bank.mine')} pressed={mine} onClick={() => setMine(!mine)} />
        <FilterChip label={t('examPaper.bank.mostUsed')} pressed={mostUsed} onClick={() => setMostUsed(!mostUsed)} />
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
              {t(narrowed ? 'examPaper.bank.noMatch' : 'examPaper.bank.empty')}
              {narrowed && <NButton type="button" size="sm" variant="outline" autoLoading={false} onClick={widen}>{t('examPaper.bank.widen')}</NButton>}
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
      {chosen && entry.isError ? t('examPaper.bank.loadFailed') : chosen ? <span className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" aria-label={t('examPaper.bank.loading')} /> : t('examPaper.bank.pick')}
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
