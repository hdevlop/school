'use client';

import { useState, type FormEvent } from 'react';
import { CopyPlus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { PaperOwner } from '../config/paperOwner';

/** What a title may be, as the API takes it. */
const TITLE = { min: 3, max: 200 };

/** Enregistrer sous: another exam (or assessment) of the same class and day, with a copy of this paper. */
export function SaveAsDialog({ open, owner, title, saving, onSave, onClose }: {
  open: boolean; owner: PaperOwner; title: string; saving: boolean; onSave: (title: string) => void; onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      {open && <SaveAs owner={owner} title={title} saving={saving} onSave={onSave} onClose={onClose} />}
    </Dialog>
  );
}

function SaveAs({ owner, title, saving, onSave, onClose }: { owner: PaperOwner; title: string; saving: boolean; onSave: (title: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(title.slice(0, TITLE.max));
  const ready = name.trim().length >= TITLE.min;
  const submit = (event: FormEvent) => { event.preventDefault(); if (ready && !saving) onSave(name.trim()); };
  return (
    <DialogContent className="w-[calc(100%-1.5rem)] max-w-md gap-4 rounded-xl p-4 sm:p-6">
      <form onSubmit={submit} className="grid gap-4">
        <DialogHeader className="flex-row items-start gap-3 text-start">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><CopyPlus className="size-5" /></span>
          <div className="grid min-w-0 gap-1">
            <DialogTitle>{t('examPaper.file.saveAs')}</DialogTitle>
            <DialogDescription>{t(`examPaper.file.saveAsHint.${owner}`)}</DialogDescription>
          </div>
        </DialogHeader>
        <label className="grid gap-1.5 text-sm font-medium">
          {t('examPaper.file.name')}
          <input dir="auto" autoFocus value={name} maxLength={TITLE.max} onChange={(event) => setName(event.target.value)} onFocus={(event) => event.target.select()}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm font-normal focus-visible:outline-2 focus-visible:outline-primary" />
        </label>
        <DialogFooter className="gap-2">
          <NButton type="button" variant="outline" autoLoading={false} disabled={saving} onClick={onClose}>{t('examPaper.word.cancel')}</NButton>
          <NButton type="submit" loading={saving} disabled={!ready}>{t('examPaper.file.saveAsConfirm')}</NButton>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
