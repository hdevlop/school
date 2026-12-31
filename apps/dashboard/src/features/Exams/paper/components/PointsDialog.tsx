'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_POINT_STEP, roundPoints, EXAM_PAPER_LIMITS } from '@sms/contracts';
import type { WritingState } from '../config/writingFormat';
import { NumberField } from './paperFields';

/**
 * The points of a written instruction, asked for on najm-editor's sheet, whose
 * ribbon has buttons only. Points typed in its words, « (2 pts) », are offered
 * as its points, and their text then goes.
 */
export function PointsDialog({ state, onClose, onApply }: { state: Pick<WritingState, 'points' | 'typed'>; onClose: () => void; onApply: (points: number | null) => void }) {
  const { t } = useTranslation();
  const [points, setPoints] = useState(state.points ?? state.typed?.value ?? 1);
  const marks = roundPoints(points);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); if (marks > 0) onApply(marks); }}>
          <DialogHeader>
            <DialogTitle>{t('examPaper.marks.value')}</DialogTitle>
            <DialogDescription>{state.typed ? t('examPaper.marks.convertHint', { text: state.typed.text }) : t('examPaper.marks.addHint')}</DialogDescription>
          </DialogHeader>
          <NumberField autoFocus className="w-24 text-center tabular-nums" aria-label={t('examPaper.marks.value')} value={points} step={0.5} min={EXAM_PAPER_POINT_STEP} max={EXAM_PAPER_LIMITS.points} onValue={setPoints} />
          <DialogFooter className="gap-2">
            {state.points !== undefined && <NButton type="button" variant="ghost" autoLoading={false} className="sm:me-auto" onClick={() => onApply(null)} aria-label={t('examPaper.marks.remove')}>{t('examPaper.marks.none')}</NButton>}
            <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.grid.cancel')}</NButton>
            <NButton type="submit" autoLoading={false} disabled={!(marks > 0)}>{t('examPaper.marks.apply')}</NButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
