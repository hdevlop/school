'use client';

import { Plus, Trash2, X } from 'lucide-react';
import { SimpleTooltip } from 'najm-kit';
import {
  EXAM_PAPER_LIMITS as limits,
  EXAM_PAPER_SHAPE_ALIGN_VALUES,
  EXAM_PAPER_SHAPE_MEASURES,
  EXAM_PAPER_SHAPE_PIECE_VALUES,
  EXAM_PAPER_SHAPE_SIDE_VALUES,
  EXAM_PAPER_SHAPE_VALUES,
  type ExamPaperQuestion,
  type ExamPaperShape,
  type ExamPaperShapeKind,
  type ExamPaperShapePiece,
} from '@sms/contracts';
import { changeShapeKind, LETTERED_SHAPES } from '../config/paperShapes';
import { usePartTranslation } from './partLanguage';
import { Field, NumberField, SelectField, TextField } from './paperFields';
import { ShapeFigure } from './PaperMath';
import type { OnQuestionChange } from './QuestionRow';

type Props = {
  question: ExamPaperQuestion;
  onChange: OnQuestionChange;
};

/** Which order a shape's letters are typed in, by kind. */
const CORNERS_HINT: Partial<Record<ExamPaperShapeKind, string>> = {
  triangle: 'examPaper.shape.cornersTriangle',
  right_triangle: 'examPaper.shape.cornersTriangle',
  circle: 'examPaper.shape.cornersCircle',
  rhombus: 'examPaper.shape.cornersRhombus',
};

/**
 * A joined shape's pieces without one: a later piece that stood against it
 * stands against the piece before it, and the others keep theirs.
 */
function withoutPiece(pieces: readonly ExamPaperShapePiece[], removed: number): ExamPaperShapePiece[] {
  return pieces.filter((_, at) => at !== removed).map(({ to, ...piece }) =>
    to === undefined || to === removed ? piece : { ...piece, to: to > removed ? to - 1 : to });
}

/** The question without its shape, and without the import's note to check it, which was about the shape. */
function withoutShape(question: ExamPaperQuestion): ExamPaperQuestion {
  const { shape: _shape, ...rest } = question;
  if (rest.review !== 'shape') return rest;
  const { review: _review, ...clean } = rest;
  return clean;
}

/**
 * A shape from the bank under the question: its kind, the measures it prints
 * ("14 dm"), its corner letters, a joined shape's pieces, and its size on the
 * paper, drawn as the paper prints it while it is typed.
 */
export function ShapeEditor({ question, onChange }: Props) {
  const { t } = usePartTranslation();
  const shape = question.shape;
  if (!shape) return null;
  const set = (change: (current: ExamPaperShape) => ExamPaperShape) =>
    onChange((current) => (current.shape ? { ...current, shape: change(current.shape) } : current));
  const setPiece = (index: number, change: Partial<ExamPaperShapePiece>) =>
    set((current) => ({ ...current, pieces: current.pieces.map((piece, at) => (at === index ? { ...piece, ...change } : piece)) }));
  const option = <T extends string>(values: readonly T[], key: string) => values.map((value) => ({ value, label: t(`${key}.${value}`) }));

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-end gap-2">
        <Field label={t('examPaper.shape.kind')} className="flex-1">
          {(id) => <SelectField id={id} value={shape.kind} options={option(EXAM_PAPER_SHAPE_VALUES, 'examPaper.shape.kinds')}
            onValue={(kind) => set((current) => changeShapeKind(current, kind))} />}
        </Field>
        <Field label={t('examPaper.shape.size')} className="w-24">
          {(id) => <NumberField id={id} value={shape.size} min={limits.shapeSizeMin} max={limits.shapeSizeMax} step={5}
            onValue={(size) => set((current) => ({ ...current, size: Math.round(size) }))} />}
        </Field>
        <SimpleTooltip content={t('examPaper.shape.remove')}>
          <button type="button" aria-label={t('examPaper.shape.remove')} onClick={() => onChange(withoutShape, { undoable: true })}
            className="flex size-9 shrink-0 items-center justify-center rounded-md border text-muted-foreground hover:border-destructive hover:text-destructive">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
      </div>

      {EXAM_PAPER_SHAPE_MEASURES[shape.kind].length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {EXAM_PAPER_SHAPE_MEASURES[shape.kind].map((name) => (
            <Field key={name} label={t(`examPaper.shape.measures.${name}`)}>
              {(id) => <TextField id={id} value={shape.measures[name] ?? ''} maxLength={limits.shapeMeasure} dir="ltr"
                placeholder={t('examPaper.shape.measurePlaceholder')}
                onChange={(event) => set((current) => ({ ...current, measures: { ...current.measures, [name]: event.target.value } }))} />}
            </Field>
          ))}
        </div>
      )}

      {LETTERED_SHAPES.includes(shape.kind) && (
        <Field label={t('examPaper.shape.corners')}
          hint={<span className="text-xs text-muted-foreground">{t(CORNERS_HINT[shape.kind] ?? 'examPaper.shape.cornersFour')}</span>}>
          {(id) => <TextField id={id} value={shape.corners} maxLength={limits.shapeCorners} dir="ltr" placeholder="ABCD"
            onChange={(event) => set((current) => ({ ...current, corners: event.target.value }))} />}
        </Field>
      )}

      {shape.kind === 'joined' && (
        <div className="grid gap-2">
          {shape.pieces.map((piece, index) => (
            <div key={index} className="grid gap-2 rounded-md border bg-muted/30 p-2">
              <div className="flex items-end gap-2">
                <Field label={t('examPaper.shape.piece', { number: index + 1 })} className="flex-1">
                  {(id) => <SelectField id={id} value={piece.kind} options={option(EXAM_PAPER_SHAPE_PIECE_VALUES, 'examPaper.shape.pieceKinds')}
                    onValue={(kind) => setPiece(index, { kind })} />}
                </Field>
                {index > 1 && (
                  <Field label={t('examPaper.shape.to')} className="flex-1">
                    {(id) => <SelectField id={id} value={String(piece.to ?? index - 1)}
                      options={shape.pieces.slice(0, index).map((_, at) => ({ value: String(at), label: t('examPaper.shape.piece', { number: at + 1 }) }))}
                      onValue={(to) => setPiece(index, { to: Number(to) === index - 1 ? undefined : Number(to) })} />}
                  </Field>
                )}
                {index > 0 && (
                  <>
                    <Field label={t('examPaper.shape.side')} className="flex-1">
                      {(id) => <SelectField id={id} value={piece.side} options={option(EXAM_PAPER_SHAPE_SIDE_VALUES, 'examPaper.shape.sides')}
                        onValue={(side) => setPiece(index, { side })} />}
                    </Field>
                    <Field label={t('examPaper.shape.align')} className="flex-1">
                      {(id) => <SelectField id={id} value={piece.align} options={option(EXAM_PAPER_SHAPE_ALIGN_VALUES, 'examPaper.shape.aligns')}
                        onValue={(align) => setPiece(index, { align })} />}
                    </Field>
                  </>
                )}
                {shape.pieces.length > 1 && (
                  <SimpleTooltip content={t('examPaper.shape.removePiece')}>
                    <button type="button" aria-label={t('examPaper.shape.removePiece')}
                      onClick={() => set((current) => ({ ...current, pieces: withoutPiece(current.pieces, index) }))}
                      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive">
                      <X className="size-4" aria-hidden />
                    </button>
                  </SimpleTooltip>
                )}
              </div>
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem_minmax(0,1fr)] items-end gap-2">
                <Field label={t('examPaper.shape.across')}>
                  {(id) => <NumberField id={id} value={piece.across} min={0.1} max={limits.shapePieceMax} onValue={(across) => setPiece(index, { across })} />}
                </Field>
                <Field label={t('examPaper.shape.printed')}>
                  {(id) => <TextField id={id} value={piece.acrossLabel} maxLength={limits.shapeMeasure} dir="ltr" placeholder={t('examPaper.shape.measurePlaceholder')}
                    onChange={(event) => setPiece(index, { acrossLabel: event.target.value })} />}
                </Field>
                <Field label={t('examPaper.shape.down')}>
                  {(id) => <NumberField id={id} value={piece.down} min={0.1} max={limits.shapePieceMax} onValue={(down) => setPiece(index, { down })} />}
                </Field>
                <Field label={t('examPaper.shape.printed')}>
                  {(id) => <TextField id={id} value={piece.downLabel} maxLength={limits.shapeMeasure} dir="ltr" placeholder={t('examPaper.shape.measurePlaceholder')}
                    onChange={(event) => setPiece(index, { downLabel: event.target.value })} />}
                </Field>
              </div>
            </div>
          ))}
          {shape.pieces.length < limits.shapePieces && (
            <button type="button"
              onClick={() => set((current) => ({ ...current, pieces: [...current.pieces, { kind: 'rectangle', across: 3, down: 3, acrossLabel: '', downLabel: '', side: 'right', align: 'end' }] }))}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-dashed text-xs font-medium text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary">
              <Plus className="size-3.5" aria-hidden />{t('examPaper.shape.addPiece')}
            </button>
          )}
        </div>
      )}

      {/* As the paper prints it: on white, whatever the editor's theme. */}
      <div className="flex justify-center overflow-x-auto rounded-md border bg-white p-3">
        <ShapeFigure shape={shape} />
      </div>
      <p className="text-xs text-muted-foreground">{t('examPaper.shape.hint')}</p>
    </div>
  );
}
