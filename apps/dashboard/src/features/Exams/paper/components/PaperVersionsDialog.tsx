'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, History, RotateCcw } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, NBadge, NButton, NErrorState, NLoadingState, SegmentedControl, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_VERSIONS_KEPT, type ExamPaper, type ExamPaperVersion } from '@sms/contracts';
import { paperChanges } from '../config/paperChanges';
import { versionTime } from '../config/paperConflict';
import type { PaperOwner } from '../config/paperOwner';
import { usePaperVersion, usePaperVersions } from '../hooks/useExamPaper';
import { Field, SelectField } from './paperFields';
import { PaperChanges } from './PaperChanges';
import { PaperLook } from './PaperLook';

type Props = {
  examId: string;
  owner: PaperOwner;
  /** The sections whose paper a restored version takes the place of, when there are several. */
  sections: string[];
  /** The paper as it is written now, saved or not. */
  current: ExamPaper;
  /** A paper as this exam shows and prints it. */
  describe: (paper: ExamPaper) => ExamPaper;
  /** An earlier copy with the exam as it was then: its name, its marks. */
  asKept: (paper: ExamPaper) => ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  onRestore: (version: ExamPaperVersion, paper: ExamPaper) => void;
  onClose: () => void;
};

/**
 * The paper's earlier versions (F12a): what each looked like, and the one to
 * go back to; what changed since, or between two of them (F12b).
 * Its pages show it as it would be restored, with the exam's name and marks of
 * now; its changes are told from what it held then. Looking changes nothing.
 * Restoring replaces the draft, which becomes a version in its turn; what is published stays until published again.
 */
export function PaperVersionsDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <VersionsContent {...props} />}
    </Dialog>
  );
}

const CURRENT = 'current';

function VersionsContent({ examId, owner, sections, current, describe, asKept, logo, ministry, onRestore }: Props) {
  const { t, language } = useTranslation();
  const { data, isFresh, isError, refetch } = usePaperVersions(examId, owner);
  const versions = isFresh && !isError ? data : null;
  // With room for both, the last version shows at once; on a phone, the list comes first.
  const wide = useMediaQuery('(min-width: 768px)');
  const [chosen, setChosen] = useState<string | null>(null);
  const version = versions?.find(({ id }) => id === chosen) ?? (wide ? versions?.[0] : undefined) ?? null;
  const held = usePaperVersion(examId, owner, version?.id ?? null);
  const paper = held.data;
  const shown = useMemo(() => paper && describe(paper), [describe, paper]);
  const time = (each: ExamPaperVersion) => versionTime(each.savedAt, language);
  // The other copy: the paper as it is now, unless another version is asked for.
  const [compared, setCompared] = useState(CURRENT);
  const other = versions?.find(({ id }) => id === compared && id !== version?.id) ?? null;
  const against = usePaperVersion(examId, owner, other?.id ?? null);
  const otherPaper = other ? against.data : current;
  // The versions are listed the last first: read from the older copy to the newer, whichever was chosen first.
  const newer = Boolean(other && version && versions && versions.indexOf(other) > versions.indexOf(version));
  const changes = useMemo(() => {
    if (!paper || !otherPaper) return null;
    const [kept, against] = [asKept(paper), other ? asKept(otherPaper) : describe(otherPaper)];
    return newer ? paperChanges(against, kept) : paperChanges(kept, against);
  }, [asKept, describe, newer, other, otherPaper, paper]);
  // Beside the pages where there is room, in their place otherwise.
  const beside = useMediaQuery('(min-width: 1280px)');
  const [tab, setTab] = useState<'look' | 'changes'>('look');
  const [older, last] = newer ? [other, version] : [version, other];

  const unread = <NErrorState title={t('examPaper.versions.previewFailed')} onRetry={() => void held.refetch()} retryLabel={t('examPaper.versions.retry')} />;
  const changed = version && (
    <aside aria-label={t('examPaper.changes.title')} data-paper-changes className="flex min-h-0 flex-1 flex-col gap-3">
      <Field label={t('examPaper.changes.with')}>
        {(id) => (
          <SelectField id={id} value={other?.id ?? CURRENT} onValue={setCompared}
            options={[{ value: CURRENT, label: t('examPaper.changes.current') }, ...(versions ?? []).filter(({ id: each }) => each !== version.id)
              .map((each) => ({ value: each.id, label: `${time(each)} · ${t(`examPaper.versions.reason.${each.reason}`)}` }))]} />
        )}
      </Field>
      <p className="text-xs text-muted-foreground">{older && (last ? t('examPaper.changes.between', { from: time(older), to: time(last) }) : t('examPaper.changes.since', { from: time(older) }))}</p>
      {/* The version itself not read is said once: beside, with its pages, or here in their place. */}
      {held.isError && !beside ? unread : other && against.isError ? <NErrorState title={t('examPaper.changes.failed')} onRetry={() => void against.refetch()} retryLabel={t('examPaper.versions.retry')} />
        : held.isError ? null : !changes ? <NLoadingState surface="panel" className="flex-1" />
          : <PaperChanges changes={changes} className="min-h-0 flex-1 overflow-y-auto pe-1" />}
    </aside>
  );

  return (
    <DialogContent className="flex h-[90dvh] max-w-5xl xl:max-w-[86rem] flex-col gap-4 overflow-hidden">
      <DialogHeader className="text-start">
        <DialogTitle className="flex items-center gap-2"><History className="size-5 text-primary" aria-hidden />{t('examPaper.versions.title')}</DialogTitle>
        <DialogDescription>{t('examPaper.versions.description', { count: EXAM_PAPER_VERSIONS_KEPT })}</DialogDescription>
      </DialogHeader>
      {isError ? <NErrorState title={t('examPaper.versions.failed')} onRetry={() => void refetch()} retryLabel={t('examPaper.versions.retry')} />
        : !versions ? <NLoadingState surface="panel" />
          : versions.length === 0 ? <p className="m-auto max-w-md text-center text-sm text-muted-foreground">{t('examPaper.versions.empty')}</p> : (
            <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
              <ul aria-label={t('examPaper.versions.list')} className={cn('min-h-0 space-y-1 overflow-y-auto', version && 'max-md:hidden')}>
                {versions.map((each) => (
                  <li key={each.id}>
                    <button type="button" aria-current={each.id === version?.id} onClick={() => setChosen(each.id)}
                      className={cn('grid w-full gap-0.5 rounded-lg border border-transparent px-3 py-2 text-start transition-colors hover:bg-muted', each.id === version?.id && 'border-primary bg-primary/5')}>
                      <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                        {time(each)}
                        {each.published && <NBadge status="published" label={t('examPaper.versions.published')} />}
                      </span>
                      <span className="text-xs text-muted-foreground">{t(`examPaper.versions.reason.${each.reason}`)}</span>
                      <span className="truncate text-xs text-muted-foreground"><bdi>{each.author ?? t('examPaper.versions.unknown')}</bdi></span>
                    </button>
                  </li>
                ))}
              </ul>
              {version && (
                <div className="grid min-h-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="flex min-h-0 min-w-0 flex-col gap-3">
                  <NButton type="button" variant="outline" autoLoading={false} className="self-start md:hidden" onClick={() => setChosen(null)}>
                    <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />{t('examPaper.versions.back')}
                  </NButton>
                  {!beside && (
                    <SegmentedControl<'look' | 'changes'> className="flex w-full p-0.5 [&_button]:h-9 [&_button]:flex-1 [&_button]:px-2 [&_button]:text-xs"
                      value={tab} ariaLabel={t('examPaper.versions.title')} onChange={setTab}
                      options={[{ value: 'look', label: t('examPaper.changes.look') }, { value: 'changes', label: changes ? `${t('examPaper.changes.title')} (${changes.length})` : t('examPaper.changes.title') }]} />
                  )}
                  {!beside && tab === 'changes' ? changed : held.isError ? unread
                    : !shown ? <NLoadingState surface="panel" className="flex-1" />
                      : <PaperLook key={version.id} paper={shown} logo={logo} ministry={ministry} className="min-h-0 flex-1" />}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="min-w-0 flex-1 basis-60 text-xs text-muted-foreground">
                      {sections.length > 0 && <span className="block font-medium text-foreground">{t('examPaper.versions.restoreSections', { sections: sections.join(', ') })}</span>}
                      {t('examPaper.versions.restoreHint')}
                    </p>
                    <NButton type="button" autoLoading={false} disabled={!paper || held.isError} onClick={() => { if (paper) onRestore(version, paper); }}>
                      <RotateCcw className="size-4" aria-hidden />{t('examPaper.versions.restore')}
                    </NButton>
                  </div>
                </div>
                {beside && changed}
                </div>
              )}
            </div>
          )}
    </DialogContent>
  );
}
