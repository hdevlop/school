'use client';

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { EXAM_PAPER_LIMITS, type ExamPaperPair, type ExamPaperQuestion } from '@sms/contracts';
import { newPaperId } from '../config/examPaperModel';
import { operationChecks, resultText } from '../config/paperCalc';
import { addPair, barText, removePair, together, withOperation, withPair, withResults } from '../config/paperEdits';
import { chartScale, chartSnap, chartValue } from '../config/paperMath';
import { followPointer } from './blockDrag';
import { Hint, leaveField, PaperTools, RemoveRow } from './OnPaperTools';
import { EditableText, fieldKey, usePaperEdit, type FieldRow, type PaperEdit } from './PaperEditing';
import { CHART, chartFrame } from './PaperMath';
import { movePairRow } from './rowMoves';
import { Words } from './Words';
import { usePartTranslation } from './partLanguage';

/**
 * A mathematics question chosen on najm-editor's sheet, set where it prints:
 * its operations typed in their boxes, their results worked out in green; its
 * bars pulled up or down, their names and values typed on them. No form opens
 * beside the paper. Where the pages are measured, the same is drawn.
 */

const openRow = (edit: PaperEdit, questionId: string, at: string, change: Parameters<PaperEdit['question']>[1]) => {
  edit.question(questionId, change);
  edit.open?.(fieldKey(questionId, at), 'all');
};

// ---- operations ------------------------------------------------------------

/** Its results show, and are typed, with the answer key alone. `remainder`: the paper's word before a division's remainder, « 36 (reste 5) ». */
export function OperationsOnPaper({ question, remainder, showKey }: { question: ExamPaperQuestion; remainder: string; showKey: boolean }) {
  const { t } = usePartTranslation();
  const checks = new Map(operationChecks(question).map((check) => [check.id, check]));
  const resultOf = (pair: ExamPaperPair) => { const calculation = checks.get(pair.id)?.calculation; return calculation ? resultText(calculation, remainder) : null; };
  const room = question.pairs.length < EXAM_PAPER_LIMITS.pairs;
  const row = (pair: ExamPaperPair, side: 'left' | 'right'): FieldRow => ({
    add: (edit, typed) => {
      const typedIn = side === 'left' ? withOperation(pair.id, typed, remainder) : withPair(pair.id, 'right', typed);
      if (!room) { edit.question(question.id, typedIn); return; }
      const id = newPaperId();
      openRow(edit, question.id, `pair:${id}:left`, together(typedIn, addPair(id, pair.id)));
    },
    remove: side === 'left' ? (edit) => edit.question(question.id, removePair(pair.id)) : undefined,
    move: movePairRow(question, pair.id, (typed) => (side === 'left' ? withOperation(pair.id, typed, remainder) : withPair(pair.id, 'right', typed))),
  });
  return (
    <>
      {question.pairs.length > 0 && (
        <div className="ops" style={{ gridTemplateColumns: `repeat(${Math.min(3, question.pairs.length)}, minmax(0, 1fr))` }}>
          {question.pairs.map((pair, index) => {
            const wrong = checks.get(pair.id)?.status === 'mismatch';
            const result = wrong ? resultOf(pair) : null;
            return (
              <div key={pair.id} className="op">
                <div className="op-head w-op" dir="ltr">
                  <span className="w-sum"><EditableText at={`pair:${pair.id}:left`} value={pair.left} row={row(pair, 'left')} math="operation" onCommit={(edit, text) => edit.question(question.id, withOperation(pair.id, text, remainder))}>
                    {pair.left.trim() ? <Words at={`pair:${pair.id}:left`} text={pair.left} math="operation" /> : <Hint name="examPaper.onPaper.operation" />}
                  </EditableText>
                  {!/=\s*$/u.test(pair.left) && ' ='}&nbsp;</span>
                  {showKey && <span className="w-answer">
                    <EditableText at={`pair:${pair.id}:right`} value={pair.right} row={row(pair, 'right')} math="text" onCommit={(edit, text) => edit.question(question.id, withPair(pair.id, 'right', text))}>
                      {pair.right.trim() ? <Words at={`pair:${pair.id}:right`} text={pair.right} math="text" /> : <Hint name="examPaper.onPaper.result" />}
                    </EditableText>
                  </span>}
                  <RemoveRow name="examPaper.onPaper.removeOperation" onRemove={(edit) => edit.question(question.id, removePair(pair.id))} />
                  {showKey && wrong && (
                    <Mend text={result ? t('examPaper.math.rowWrong', { number: index + 1, result }) : t('examPaper.math.rowWrongPlain', { number: index + 1 })}
                      onMend={result ? (edit) => edit.question(question.id, withPair(pair.id, 'right', result)) : undefined} />
                  )}
                </div>
                {Array.from({ length: Math.max(1, question.lines) }, (_, line) => <div key={line} className="op-line" />)}
              </div>
            );
          })}
        </div>
      )}
      <PaperTools tools={[
        ...(room ? [{ name: 'examPaper.onPaper.addOperation', run: (edit: PaperEdit) => { const id = newPaperId(); openRow(edit, question.id, `pair:${id}:left`, addPair(id)); } }] : []),
        ...(showKey && question.pairs.some((pair) => checks.get(pair.id)?.status === 'empty' && resultOf(pair))
          ? [{ name: 'examPaper.math.calculate', plain: true, run: (edit: PaperEdit) => edit.question(question.id, withResults(remainder)) }] : []),
      ]} />
    </>
  );
}

/** A result that is not its calculation's, under it, and the click that mends it. */
function Mend({ text, onMend }: { text: string; onMend?: (edit: PaperEdit) => void }) {
  const { t, words } = usePartTranslation();
  const edit = usePaperEdit();
  return (
    <span className="w-wrong" data-screen-only="" {...words}>
      {text}{onMend && <> <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { if (edit) onMend(edit); }}>{t('examPaper.math.correct')}</button></>}
    </span>
  );
}

// ---- bar chart ---------------------------------------------------------------

const percent = (value: number, of: number) => `${(value / of) * 100}%`;

export function ChartOnPaper({ question, showKey }: { question: ExamPaperQuestion; showKey: boolean }) {
  const edit = usePaperEdit();
  const { t } = usePartTranslation();
  // Pulled, a bar keeps the scale it was taken on: the whole chart would move under the pointer.
  const [held, setHeld] = useState<{ top: number; step: number } | null>(null);
  const plot = useRef<SVGSVGElement>(null);
  const bars = question.pairs.map((pair) => ({ pair, value: chartValue(pair.right) }));
  const draw = question.chart === 'draw';
  // The bars the pupil is to draw are the key's.
  const drawn = !draw || showKey;
  const scale = held ?? chartScale(Math.max(0, ...bars.map((bar) => bar.value ?? 0)));
  const { plotHeight, y, ticks, place } = chartFrame(scale, bars.length);
  const room = bars.length < EXAM_PAPER_LIMITS.pairs;

  const row = (pair: ExamPaperPair, side: 'left' | 'right'): FieldRow => ({
    add: (at, typed) => {
      const typedIn = withPair(pair.id, side, typed);
      if (side === 'left') { openRow(at, question.id, `pair:${pair.id}:right`, typedIn); return; }
      if (!room) { at.question(question.id, typedIn); return; }
      const id = newPaperId();
      openRow(at, question.id, `pair:${id}:left`, together(typedIn, addPair(id, pair.id)));
    },
    remove: side === 'left' ? (at) => at.question(question.id, removePair(pair.id)) : undefined,
    move: movePairRow(question, pair.id, (typed) => withPair(pair.id, side, typed)),
  });
  const text = (pair: ExamPaperPair, side: 'left' | 'right'): ReactNode => (
    <EditableText at={`pair:${pair.id}:${side}`} value={pair[side]} row={row(pair, side)} onCommit={(at, typed) => at.question(question.id, withPair(pair.id, side, typed))}>
      {pair[side].trim() ? <Words at={`pair:${pair.id}:${side}`} text={pair[side]} /> : <Hint name={side === 'left' ? 'examPaper.onPaper.barName' : 'examPaper.question.barValue'} />}
    </EditableText>
  );

  /** A bar's value set by hand, on the round values between two graduations; `drag` names the pull it belongs to. */
  const setValue = (pair: ExamPaperPair, value: number, drag?: string) => {
    const snap = chartSnap(scale.step);
    const next = barText(Math.max(0, Math.round(value / snap) * snap));
    if (next !== pair.right) edit?.question(question.id, withPair(pair.id, 'right', next), drag);
    return next;
  };
  const pull = (event: PointerEvent<HTMLElement>, pair: ExamPaperPair, value: number) => {
    const frame = plot.current?.getBoundingClientRect();
    if (event.button !== 0 || !edit || !frame) return;
    event.preventDefault();
    event.stopPropagation();
    // What is typed elsewhere is kept first.
    leaveField();
    const unit = scale.top / (frame.height * (plotHeight / CHART.height));
    const start = event.clientY - frame.top;
    const drag = `drag:bar:${pair.id}:${event.timeStamp}`;
    let now = pair.right;
    followPointer(event, {
      begin: () => setHeld(scale),
      move: (_x, clientY) => {
        const by = start - (clientY - (plot.current?.getBoundingClientRect().top ?? frame.top));
        now = setValue({ ...pair, right: now }, Math.min(scale.top * 1.25, value + by * unit), drag);
      },
      end: (dropped) => {
        setHeld(null);
        if (!dropped && now !== pair.right) edit.question(question.id, withPair(pair.id, 'right', pair.right), drag);
      },
    });
  };
  const nudge = (event: KeyboardEvent, pair: ExamPaperPair, value: number) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (!by || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    setValue(pair, value + by * chartSnap(scale.step));
  };
  const at = (left: number, top: number): CSSProperties => ({ left: percent(left, CHART.width), top: percent(top, CHART.height) });

  return (
    <>
      {draw && bars.length > 0 && (
        // The values the pupil draws from, in the paper's direction.
        <table className="fill-table chart-data">
          <tbody>
            <tr>{bars.map(({ pair }) => <th key={pair.id} dir="auto">{text(pair, 'left')}</th>)}</tr>
            <tr>{bars.map(({ pair }) => <td key={pair.id} dir="ltr">{text(pair, 'right')}</td>)}</tr>
          </tbody>
        </table>
      )}
      {bars.length > 0 && (
        <div className="chart" dir="ltr">
          <div className="w-chart">
            <div className="w-plot">
              <svg ref={plot} width={`${CHART.width}mm`} height={`${CHART.height}mm`} viewBox={`0 0 ${CHART.width} ${CHART.height}`}>
                {ticks.map((tick) => (
                  <g key={tick}>
                    <line x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'base' : 'tick'} />
                    <text x={CHART.left - 1.5} y={y(tick)} className="value" textAnchor="end" dominantBaseline="central">{tick}</text>
                  </g>
                ))}
                {bars.map(({ pair, value }, index) => {
                  const { x, width } = place(index);
                  const height = Math.max(0, y(0) - y(value ?? 0));
                  return (
                    <g key={pair.id}>
                      {drawn && <rect x={x} y={y(0) - height} width={width} height={height} className={draw ? 'bar key' : 'bar'} />}
                      {drawn && <rect x={x + width / 2 - 2.5} y={y(0) - height - 0.7} width={5} height={1.4} rx={0.7} className="w-grip" data-screen-only="" />}
                      {draw && <text x={x + width / 2} y={CHART.height - CHART.bottom / 2} className="name" textAnchor="middle" dominantBaseline="central">{pair.left.trim()}</text>}
                    </g>
                  );
                })}
              </svg>
              {/* Pulled for its value; clicked, its value is typed. Over the drawing: a finger on one of its shapes would scroll the page. */}
              {drawn && bars.map(({ pair, value }, index) => {
                const { x, width } = place(index);
                const height = Math.max(0, y(0) - y(value ?? 0)) + 6;
                const name = t('examPaper.onPaper.pullBar', { name: pair.left.trim() || String(index + 1) });
                return (
                  <span key={pair.id} className="w-pull" data-screen-only="" data-bar={pair.id} title={name}
                    style={{ ...at(x - 1, y(0) - height), width: percent(width + 2, CHART.width), height: percent(height, CHART.height) }}
                    role="slider" aria-orientation="vertical" tabIndex={edit ? 0 : undefined} aria-label={name} aria-valuemin={0} aria-valuenow={value ?? 0} aria-valuetext={pair.right}
                    onClick={(event) => { event.stopPropagation(); edit?.open?.(fieldKey(question.id, `pair:${pair.id}:right`), 'all'); }} onMouseDown={(event) => event.preventDefault()}
                    onPointerDown={(event) => pull(event, pair, value ?? 0)} onKeyDown={(event) => nudge(event, pair, value ?? 0)} />
                );
              })}
              {!draw && bars.map(({ pair, value }, index) => {
                const { x, width } = place(index);
                return (
                  <span key={pair.id} data-screen-only="">
                    <span className={showKey || held || !pair.right.trim() ? 'w-value' : 'w-value quiet'} style={at(x + width / 2, y(value ?? 0) - 1.6)}>{text(pair, 'right')}</span>
                    <span className="w-name" dir="auto" style={at(x + width / 2, CHART.height - CHART.bottom / 2)}>{text(pair, 'left')}</span>
                  </span>
                );
              })}
            </div>
            <div className="w-bars" data-screen-only="">
              {bars.map(({ pair }, index) => (
                <span key={pair.id} style={{ left: at(place(index).x + place(index).width / 2, 0).left }}>
                  <RemoveRow name="examPaper.onPaper.removeBar" onRemove={(target) => target.question(question.id, removePair(pair.id))} />
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      <PaperTools tools={room
        ? [{ name: 'examPaper.onPaper.addBar', run: (target) => { const id = newPaperId(); openRow(target, question.id, `pair:${id}:left`, addPair(id)); } }] : []} />
    </>
  );
}

export const MATH_ON_PAPER_CSS = `
/* As tall as it prints: a result with no room beside its operation hangs over the first line of working. */
.exam-paper .w-op{position:relative;overflow:visible;display:flex;flex-wrap:wrap;align-items:flex-start;align-content:flex-start}
.exam-paper .w-op .ed.is-editing{white-space:pre}
.exam-paper .w-op .w-answer{height:0;position:relative;z-index:1}
.exam-paper .w-op .w-answer>.ed{background:#fff}
.exam-paper .w-op>.w-x{position:absolute;top:-2.4mm;right:-2.4mm;width:4.8mm;height:4.8mm;margin:0;line-height:4.4mm;border-radius:999px;background:#fff;border:0.8pt solid #9ca3af}
.exam-paper .w-wrong{position:absolute;top:100%;left:1mm;right:1mm;z-index:2;white-space:normal;background:#fff;border:0.8pt dashed #d97706;border-radius:1mm;padding:0.6mm 1.4mm;margin-top:6.8mm;font:400 8.5pt/1.3 system-ui,sans-serif;color:#b45309}
.exam-paper .w-wrong button{all:unset;cursor:pointer;font-weight:600;text-decoration:underline}
.exam-paper .w-plot{position:relative}
.exam-paper .w-chart{width:${CHART.width}mm;max-width:100%;container-type:inline-size}
.exam-paper .w-chart svg{display:block;width:100%}
.exam-paper .w-chart .w-value,.exam-paper .w-chart .w-name{position:absolute;white-space:nowrap;font:700 ${(3.2 / CHART.width) * 100}cqw/1.2 Arial,sans-serif}
.exam-paper .w-chart .w-value{transform:translate(-50%,-100%);color:#15803d}
.exam-paper .w-chart .w-name{transform:translate(-50%,-50%);color:#111}
/* The value read on it is the key's: without it, there only while it is typed. */
.exam-paper .w-chart .w-value.quiet:not(:has(.is-editing)){visibility:hidden}
.exam-paper .w-chart .w-grip{fill:#fff;stroke:#15803d;stroke-width:0.4;pointer-events:none}
.exam-paper .w-chart .w-pull{position:absolute;border-radius:1mm;cursor:ns-resize;touch-action:none;outline:none}
.exam-paper .w-chart .w-pull:is(:hover,:focus-visible){background:rgb(21 128 61 / .14)}
.exam-paper .w-bars{position:relative;height:0;z-index:2}
.exam-paper .w-bars>span{position:absolute;transform:translateX(-50%)}
`;
