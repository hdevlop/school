'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { BookmarkPlus, CornerDownLeft, FileQuestion, Heading, ImageIcon, NotebookPen, Pilcrow, Table2, type LucideIcon } from 'lucide-react';
import { Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NajmScroll, NButton, cn } from 'najm-kit';
import { examBankTitle, type ExamPaper } from '@sms/contracts';
import { formatPoints } from '../config/examPaperModel';
import type { FreeSelection } from '../config/paperFreeText';
import { exerciseKeys, reuseContent, reuseItems, selectedKeys, type ReuseItem } from '../config/paperReuse';
import { usePartTranslation } from './partLanguage';
import { PaperSample } from './PaperPreview';
import { BankSaveFields, useBankSave, type BankContext } from './QuestionBank';

const ICONS: Record<ReuseItem['kind'], LucideIcon> = {
  title: Heading, paragraph: Pilcrow, table: Table2, image: ImageIcon, lines: NotebookPen, question: FileQuestion,
};

const same = (keys: readonly string[], chosen: ReadonlySet<string>) => keys.length === chosen.size && keys.every((key) => chosen.has(key));

/**
 * Keeping some of the paper for another one: what the teacher selected, the
 * exercise the caret is in (from its heading to the next, its tables, pictures
 * and answer areas with it) or the whole place, each item to add or leave out,
 * and how it prints. Saved to the bank; the paper does not change.
 */
export function ReuseDialog({ paper, at, keys: taken, context, onClose }: {
  paper: ExamPaper; at: FreeSelection;
  /** What is selected, when the selection goes over several things (paperSpan). */
  keys?: readonly string[];
  context: BankContext; onClose: () => void;
}) {
  const { t, words } = usePartTranslation();
  const listId = useId();
  const items = useMemo(() => reuseItems(paper, at.partId), [paper, at.partId]);
  const scopes = useMemo(() => {
    const found = [
      { name: 'selection', keys: taken ?? selectedKeys(paper, at) },
      { name: 'exercise', keys: exerciseKeys(paper, at) },
      { name: 'all', keys: items.map((item) => item.key) },
    ].filter(({ keys }) => keys.length);
    // Two names for the same items would only make the teacher wonder: the first one says it.
    return found.filter(({ keys }, index) => !found.slice(0, index).some((other) => same(other.keys, new Set(keys))));
  }, [items, paper, at, taken]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(scopes[0]?.keys));
  const content = useMemo(() => reuseContent(paper, at.partId, chosen), [paper, at.partId, chosen]);
  const first = items.find((item) => chosen.has(item.key) && item.text.trim());
  const [typed, setTyped] = useState<string | null>(null);
  // The title follows what is chosen until the teacher types one of their own.
  const title = typed ?? (examBankTitle(first?.text ?? '') || t('examPaper.bank.selectionKind'));
  const { shared, setShared, submit, saving } = useBankSave(context);
  // A title with nothing under it is nothing to put back: it is said, rather than « tick an item » beside a ticked one.
  const titleAlone = !content && chosen.size > 0;
  const points = items.reduce((sum, item) => sum + (chosen.has(item.key) ? item.points : 0), 0);
  const toggle = (key: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(key); else next.delete(key);
    setChosen(next);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!content || !title.trim()) return;
    if (await submit(content, title, t('examPaper.reuse.saved'))) onClose();
  };
  const exercise = content && 'exercise' in content ? content.exercise : null;
  const blocks = content && 'selection' in content ? content.selection.blocks : exercise?.blocks;
  const sample = exercise?.part ?? { id: 'sample', title: '', planned: 0, questions: [] };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      {/* The caret goes back where it was: the editor puts it there, not the dialog. */}
      <DialogContent {...words} className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-4xl flex-col overflow-hidden rounded-xl p-4 sm:p-6"
        onCloseAutoFocus={(event) => event.preventDefault()}>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col gap-4">
          <DialogHeader className="flex-row items-center gap-3 text-start">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><BookmarkPlus className="size-5" /></span>
            <div className="grid gap-1">
              <DialogTitle>{t('examPaper.reuse.title')}</DialogTitle>
              <DialogDescription>{t('examPaper.reuse.lead')}</DialogDescription>
            </div>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:overflow-hidden">
            <div className="flex min-w-0 flex-col gap-3 md:min-h-0 md:overflow-y-auto md:pe-1">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('examPaper.bank.scope')}>
                {scopes.map(({ name, keys }) => (
                  <NButton key={name} type="button" size="sm" autoLoading={false} aria-pressed={same(keys, chosen)}
                    variant={same(keys, chosen) ? 'default' : 'outline'} onClick={() => setChosen(new Set(keys))}>
                    {t(`examPaper.reuse.scope.${name}`)}
                  </NButton>
                ))}
              </div>
              <NajmScroll axis="y" autoHide="leave" className="h-52 shrink-0 rounded-lg border">
                <ul className="grid p-1" aria-label={t('examPaper.bank.scope')}>
                  {items.map((item) => {
                    const Icon = ICONS[item.kind];
                    const id = `${listId}-${item.key}`;
                    const kind = t(`examPaper.reuse.kind.${item.kind}`);
                    return (
                      <li key={item.key}>
                        <label htmlFor={id} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted">
                          <Checkbox id={id} checked={chosen.has(item.key)} onCheckedChange={(on) => toggle(item.key, on === true)} />
                          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          <span dir="auto" className={cn('min-w-0 flex-1 truncate', (item.heading || item.kind === 'title') && 'font-semibold')}>
                            {item.text.trim().replace(/[{}]/gu, '') || kind}
                          </span>
                          {item.points > 0 && (
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('examPaper.pointsShort', { count: item.points })}</span>
                          )}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </NajmScroll>
              <p className="flex items-start gap-2 text-xs text-muted-foreground" aria-live="polite">
                <CornerDownLeft className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>
                  {t(titleAlone ? 'examPaper.reuse.titleAlone' : !content ? 'examPaper.reuse.choose' : exercise ? 'examPaper.reuse.asPart' : 'examPaper.reuse.asWriting')}
                  {points > 0 && ` ${t('examPaper.reuse.points', { points: formatPoints(points, context.language) })}`}
                </span>
              </p>
              <BankSaveFields title={title} onTitle={setTyped} context={context} shared={shared} onShared={setShared} />
            </div>
            <section className="flex min-h-[14rem] flex-col overflow-hidden rounded-lg border" aria-label={t('examPaper.reuse.preview')}>
              <h3 className="shrink-0 border-b bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('examPaper.reuse.preview')}</h3>
              <div className="min-h-0 flex-1 overflow-auto bg-white">
                {content && <div className="[zoom:0.75]"><PaperSample part={sample} blocks={blocks} language={context.language} /></div>}
              </div>
            </section>
          </div>

          <DialogFooter className="gap-2">
            <NButton type="button" variant="outline" autoLoading={false} onClick={onClose} disabled={saving}>{t('examPaper.publish.back')}</NButton>
            <NButton type="submit" loading={saving} disabled={!content || !title.trim()}>
              <BookmarkPlus className="size-4" aria-hidden />{t('examPaper.bank.confirmSave')}
            </NButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
