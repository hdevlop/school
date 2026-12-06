import { Fragment, type ReactNode } from 'react';
import type { ExamPaperQuestion } from '@sms/contracts';
import { chartScale, chartValue, labelOffset, mathPieces, parseShapes } from '../config/paperMath';

/**
 * The mathematics a paper prints: plain markup and inline SVG, so the print
 * frame, which copies the paper's markup, prints them as they show.
 */

/** Text with its fractions stacked and its m², dm³ raised. */
export function MathText({ text }: { text: string }) {
  return (
    <>
      {mathPieces(text).map((piece, index) => {
        if (typeof piece === 'string') return <Fragment key={index}>{piece}</Fragment>;
        if ('fraction' in piece) {
          return (
            <span key={index} className="frac" dir="ltr">
              <span>{piece.fraction[0]}</span>
              <span>{piece.fraction[1]}</span>
            </span>
          );
        }
        return <Fragment key={index}>{piece.unit}<sup>{piece.power}</sup></Fragment>;
      })}
    </>
  );
}

/**
 * Operations to set out and solve, side by side as on the provincial papers:
 * each its own column, its number and operation on top, working lines below.
 */
export function Operations({ question, showKey }: { question: ExamPaperQuestion; showKey: boolean }) {
  const operations = question.pairs.filter((pair) => pair.left.trim());
  if (!operations.length) return null;
  return (
    <div className="ops" style={{ gridTemplateColumns: `repeat(${Math.min(3, operations.length)}, minmax(0, 1fr))` }}>
      {operations.map((pair, index) => (
        <div key={pair.id} className="op">
          <div className="op-head" dir="ltr">
            <b>{index + 1}/</b> <MathText text={pair.left.trim()} />
            {!/=\s*$/u.test(pair.left) && ' ='}
            {showKey && pair.right.trim() && <span className="key-inline"> <MathText text={pair.right} /></span>}
          </div>
          {Array.from({ length: Math.max(1, question.lines) }, (_, line) => <div key={line} className="op-line" />)}
        </div>
      ))}
    </div>
  );
}

/** One square of the squared paper: 5 mm, as the exam papers' grids. */
const SQUARE_MM = 5;

/**
 * Squared paper or a blank box to draw in, with the axis of symmetry and the
 * shapes the question gives. Shapes are drawn left to right whatever the
 * paper's language, as a figure is.
 */
export function Figure({ question }: { question: ExamPaperQuestion }) {
  const { grid, columns, rows, axis, shapes: typed } = question.figure;
  const { shapes } = parseShapes(typed);
  const lines: ReactNode[] = [];
  if (grid) {
    for (let x = 1; x < columns; x++) lines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={rows} className="sq" />);
    for (let y = 1; y < rows; y++) lines.push(<line key={`y${y}`} x1={0} y1={y} x2={columns} y2={y} className="sq" />);
  }
  return (
    <div className="figure" dir="ltr">
      <svg width={`${columns * SQUARE_MM}mm`} height={`${rows * SQUARE_MM}mm`} viewBox={`0 0 ${columns} ${rows}`} role="img">
        <rect x={0} y={0} width={columns} height={rows} className="edge" />
        {lines}
        {axis !== null && axis > 0 && axis < columns && (
          <>
            <line x1={axis} y1={0} x2={axis} y2={rows} className="axis" />
            <text x={axis + 0.25} y={0.85} className="label">(D)</text>
          </>
        )}
        {shapes.map((shape, index) => {
          const path = shape.points.map((point) => `${point.x},${point.y}`).join(' ');
          return (
            <g key={index}>
              {shape.points.length > 1 && (shape.closed
                ? <polygon points={path} className="shape" />
                : <polyline points={path} className="shape" />)}
              {shape.points.map((point, at) => {
                const place = labelOffset(point, shape);
                return (
                  <g key={at}>
                    {shape.points.length === 1 && <circle cx={point.x} cy={point.y} r={0.12} className="dot" />}
                    {point.label && <text x={place.x} y={place.y} className="label" textAnchor="middle" dominantBaseline="central">{point.label}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const CHART = { width: 120, height: 62, left: 11, bottom: 8, top: 4, right: 3 } as const;

/** A bar chart to read: the bars as typed, on a round scale, left to right. */
export function Chart({ question }: { question: ExamPaperQuestion }) {
  const bars = question.pairs
    .map((pair) => ({ id: pair.id, label: pair.left.trim(), value: chartValue(pair.right) }))
    .filter((bar): bar is { id: string; label: string; value: number } => Boolean(bar.label) && bar.value !== null);
  if (!bars.length) return null;
  const { top, step } = chartScale(Math.max(...bars.map((bar) => bar.value)));
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const y = (value: number) => CHART.top + plotHeight * (1 - value / top);
  const slot = plotWidth / bars.length;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step);
  return (
    <div className="chart" dir="ltr">
      <svg width={`${CHART.width}mm`} height={`${CHART.height}mm`} viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'base' : 'tick'} />
            <text x={CHART.left - 1.5} y={y(tick)} className="value" textAnchor="end" dominantBaseline="central">{tick}</text>
          </g>
        ))}
        {bars.map((bar, index) => {
          const width = Math.min(12, slot * 0.55);
          const x = CHART.left + slot * index + (slot - width) / 2;
          return (
            <g key={bar.id}>
              <rect x={x} y={y(bar.value)} width={width} height={Math.max(0, y(0) - y(bar.value))} className="bar" />
              <text x={x + width / 2} y={CHART.height - CHART.bottom / 2} className="name" textAnchor="middle" dominantBaseline="central">{bar.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
