'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, History, RotateCcw } from 'lucide-react';
import { cn, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, NBadge, NButton, NErrorState, NLoadingState, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_VERSIONS_KEPT, type ExamPaper, type ExamPaperVersion } from '@sms/contracts';
import { versionTime } from '../config/paperConflict';
import type { PaperOwner } from '../config/paperOwner';
import { usePaperVersion, usePaperVersions } from '../hooks/useExamPaper';
import { PaperLook } from './PaperLook';

type Props = {
  examId: string;
  owner: PaperOwner;
  /** The sections whose paper a restored version takes the place of, when there are several. */
  sections: string[];
  /** A paper as this exam shows and prints it. */
  describe: (paper: ExamPaper) => ExamPaper;
  logo?: string | null;
  ministry?: string | null;
  onRestore: (version: ExamPaperVersion, paper: ExamPaper) => void;
  onClose: () => void;
};

/**
 * The paper's earlier versions (F12a): what each looked like, and the one to
 * go back to. Looking changes nothing. Restoring replaces the draft, which
 * becomes a version in its turn; what is published stays until published again.
 */
export function PaperVersionsDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
      {open && <VersionsContent {...props} />}
    </Dialog>
  );
}

function VersionsContent({ examId, owner, sections, describe, logo, ministry, onRestore }: Props) {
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

  return (
    <DialogContent className="flex h-[90dvh] max-w-5xl flex-col gap-4 overflow-hidden">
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
                <div className="flex min-h-0 flex-col gap-3">
                  <NButton type="button" variant="outline" autoLoading={false} className="self-start md:hidden" onClick={() => setChosen(null)}>
                    <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />{t('examPaper.versions.back')}
                  </NButton>
                  {held.isError ? <NErrorState title={t('examPaper.versions.previewFailed')} onRetry={() => void held.refetch()} retryLabel={t('examPaper.versions.retry')} />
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
              )}
            </div>
          )}
    </DialogContent>
  );
}
