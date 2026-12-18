'use client';

import { useMemo } from 'react';
import { FileDown } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { groupExportNotes, type ExportNote } from '../config/paperDocx';

const SHOWN_PLACES = 3;

/**
 * After a Word file is downloaded, what in it is not as the paper has it:
 * drawings made pictures, a Seyès ruling drawn as lines, line numbers left
 * out, a picture that could not be prepared. Shown only when there is any.
 */
export function WordExportDialog({ exported, onClose }: { exported: { key: boolean; notes: ExportNote[] } | null; onClose: () => void }) {
  const { t } = useTranslation();
  const notes = useMemo(() => groupExportNotes(exported?.notes ?? []), [exported]);
  return (
    <Dialog open={Boolean(exported)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg rounded-xl">
        <DialogHeader className="flex-row items-start gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <FileDown className="size-5 text-primary" />
          </span>
          <div className="min-w-0 space-y-1">
            <DialogTitle>{t(exported?.key ? 'examPaper.export.keyDone' : 'examPaper.export.done')}</DialogTitle>
            <DialogDescription>{t('examPaper.export.changed')}</DialogDescription>
          </div>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          {notes.map((note) => (
            <li key={note.kind} className="rounded-md border p-2.5">
              <p>{t(`examPaper.export.note.${note.kind}`)} <span className="text-muted-foreground">({note.count})</span></p>
              {note.near.length > 0 && (
                <p className="mt-1 truncate text-xs text-muted-foreground" dir="auto">
                  {note.near.slice(0, SHOWN_PLACES).join(' · ')}{note.near.length > SHOWN_PLACES ? ' …' : ''}
                </p>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <NButton type="button" autoLoading={false} onClick={onClose}>{t('examPaper.export.close')}</NButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
