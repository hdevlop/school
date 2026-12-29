import { Fragment, type ReactNode } from 'react';
import type { ExamPaperQuestion, ExamPaperShape } from '@sms/contracts';
import { axisSegment, chartScale, chartValue, figureAxis, figureShapes, figureSquare, isLine, isNote, labelOffset, lineAcross, lineNamePlace, mathPieces, mirrorShapes, type FigureShape } from '../config/paperMath';
import { printedSigns } from '../config/paperCalc';
import { drawShape, SHAPE_STYLE } from '../config/paperShapes';
import { OpenedText } from './PaperEditing';
import { DrawnWords, Words } from './Words';

/**
 * The mathematics a paper prints: plain markup and inline SVG, so the print
 * frame, which copies the paper's markup, prints them as they show.
 */

/**
 * Text with its fractions stacked, its m², dm³ raised and a keyboard's x
 * between two numbers printed ×; in an operation (`operation`), its - printed −.
 */
export function MathText({ text, operation = false }: { text: string; operation?: boolean }) {
  return (
    <>
      {mathPieces(printedSigns(text, operation)).map((piece, index) => {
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
 * each its own column, its operation on top, working lines below.
 */
export function Operations({ question, showKey }: { question: ExamPaperQuestion; showKey: boolean }) {
  const operations = question.pairs.filter((pair) => pair.left.trim());
  if (!operations.length) return null;
  return (
    <div className="ops" style={{ gridTemplateColumns: `repeat(${Math.min(3, operations.length)}, minmax(0, 1fr))` }}>
      {operations.map((pair) => (
        <div key={pair.id} className="op">
          <div className="op-head" dir="ltr">
            {/* No number before it: "1/ 437 + 48" reads as a fraction, a pupil copies it into the operation. */}
            <OpenedText at={`pair:${pair.id}:left`} value={pair.left}><Words at={`pair:${pair.id}:left`} text={pair.left} math="operation" /></OpenedText>
            {!/=\s*$/u.test(pair.left) && ' ='}
            {showKey && pair.right.trim() && <span className="key-inline"> <OpenedText at={`pair:${pair.id}:right`} value={pair.right}><Words at={`pair:${pair.id}:right`} text={pair.right} math="text" /></OpenedText></span>}
          </div>
          {Array.from({ length: Math.max(1, question.lines) }, (_, line) => <div key={line} className="op-line" />)}
        </div>
      ))}
    </div>
  );
}

/**
 * Shapes on a figure's squares: each one's sides, a lone point as a dot, the
 * points' names set off the sides, and a line (d) drawn across the frame with
 * its name near its end. The paper and the builder's drawing grid both draw
 * them, each with its own classes. `scale` shrinks the names and their
 * distance on large squares, so a name keeps its printed size.
 */
export function ShapeMarks({ shapes, columns, rows, scale = 1, line = 'shape', label = 'label', dot = 'dot' }: {
  shapes: readonly FigureShape[];
  columns: number;
  rows: number;
  scale?: number;
  line?: string;
  label?: string;
  dot?: string;
}) {
  const named = (text: string, x: number, y: number) => (
    <text x={x} y={y} className={label} style={scale === 1 ? undefined : { fontSize: 0.72 * scale }} textAnchor="middle" dominantBaseline="central">{text}</text>
  );
  return shapes.map((shape, index) => {
    // Words written on the figure, centred on their place.
    if (isNote(shape)) return <g key={index}>{named(shape.text ?? '', shape.points[0].x, shape.points[0].y)}</g>;
    const path = shape.points.map((point) => `${point.x},${point.y}`).join(' ');
    const across = isLine(shape) ? lineAcross(shape.points[0], shape.points[1], columns, rows) : null;
    const nameAt = shape.name && !shape.closed && shape.points.length > 1
      ? lineNamePlace(across ? across[1] : shape.points[shape.points.length - 1], across ? across[0] : shape.points[shape.points.length - 2], { columns, rows }, scale)
      : null;
    return (
      <g key={index}>
        {across
          ? <line x1={across[0].x} y1={across[0].y} x2={across[1].x} y2={across[1].y} className={line} />
          : shape.points.length > 1 && (shape.closed
            ? <polygon points={path} className={line} />
            : <polyline points={path} className={line} />)}
        {shape.points.map((point, at) => {
          const place = labelOffset(point, shape, 0.6 * scale);
          return (
            <g key={at}>
              {(shape.points.length === 1 || (across && point.label)) && <circle cx={point.x} cy={point.y} r={0.12 * scale} className={dot} />}
              {point.label && named(point.label, place.x, place.y)}
            </g>
          );
        })}
        {nameAt && shape.name && named(`(${shape.name})`, nameAt.x, nameAt.y)}
      </g>
    );
  });
}

/**
 * Squared paper (5 mm or 1 cm squares, printed at their real size) or a blank box to draw in, with the axis of symmetry and the
 * shapes the question gives. Shapes are drawn left to right whatever the
 * paper's language, as a figure is. The answer key adds, in green, what only
 * it draws and, with `mirror` on, the shapes' image across the axis.
 */
export function Figure({ question, showKey = false }: { question: ExamPaperQuestion; showKey?: boolean }) {
  const { grid, columns, rows, mirror } = question.figure;
  const { shapes, keyShapes } = figureShapes(question.figure);
  const axis = figureAxis(question.figure);
  const square = figureSquare(question.figure);
  // Names and lines keep their printed size on 1 cm squares.
  const scale = 5 / square;
  const segment = axis && axisSegment(axis, columns, rows, scale);
  const lines: ReactNode[] = [];
  if (grid) {
    for (let x = 1; x < columns; x++) lines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={rows} className="sq" />);
    for (let y = 1; y < rows; y++) lines.push(<line key={`y${y}`} x1={0} y1={y} x2={columns} y2={y} className="sq" />);
  }
  return (
    <div className={square === 10 ? 'figure cm' : 'figure'} dir="ltr">
      <svg width={`${columns * square}mm`} height={`${rows * square}mm`} viewBox={`0 0 ${columns} ${rows}`} role="img">
        <rect x={0} y={0} width={columns} height={rows} className="edge" />
        {lines}
        {segment && (
          <>
            <line x1={segment.from.x} y1={segment.from.y} x2={segment.to.x} y2={segment.to.y} className="axis" />
            <text x={segment.name.x} y={segment.name.y} textAnchor={segment.name.anchor} className="label" style={scale === 1 ? undefined : { fontSize: 0.72 * scale }}>(D)</text>
          </>
        )}
        <ShapeMarks shapes={shapes} columns={columns} rows={rows} scale={scale} />
        {showKey && mirror && axis !== null && (
          <ShapeMarks shapes={mirrorShapes(shapes, axis)} columns={columns} rows={rows} scale={scale} line="shape key" label="label key" dot="dot key" />
        )}
        {showKey && keyShapes.length > 0 && (
          <ShapeMarks shapes={keyShapes} columns={columns} rows={rows} scale={scale} line="shape key" label="label key" dot="dot key" />
        )}
      </svg>
    </div>
  );
}

/** A chart's room, in mm. */
export const CHART = { width: 120, height: 62, left: 11, bottom: 8, top: 4, right: 3 } as const;

/** Where a scale's values and each of `count` bars stand in it. */
export function chartFrame({ top, step }: { top: number; step: number }, count: number) {
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const slot = plotWidth / count;
  const width = Math.min(12, slot * 0.55);
  return {
    plotHeight,
    y: (value: number) => CHART.top + plotHeight * (1 - value / top),
    ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step),
    place: (index: number) => ({ x: CHART.left + slot * index + (slot - width) / 2, width }),
  };
}

/**
 * A bar chart: the bars as typed, on a round scale, left to right. To read,
 * it prints them; to draw (`question.chart` « draw »), it prints the values in
 * a table above an empty chart, its scale and the bars' names given, and the
 * answer key draws the bars in green.
 */
export function Chart({ question, showKey = false }: { question: ExamPaperQuestion; showKey?: boolean }) {
  const bars = question.pairs
    .map((pair) => ({ id: pair.id, label: pair.left.trim(), typed: pair.right.trim(), value: chartValue(pair.right) }))
    .filter((bar): bar is { id: string; label: string; typed: string; value: number } => Boolean(bar.label) && bar.value !== null);
  if (!bars.length) return null;
  const draw = question.chart === 'draw';
  const { y, ticks, place } = chartFrame(chartScale(Math.max(...bars.map((bar) => bar.value))), bars.length);
  const chart = (
    <div className="chart" dir="ltr">
      <svg width={`${CHART.width}mm`} height={`${CHART.height}mm`} viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'base' : 'tick'} />
            <text x={CHART.left - 1.5} y={y(tick)} className="value" textAnchor="end" dominantBaseline="central">{tick}</text>
          </g>
        ))}
        {bars.map((bar, index) => {
          const { x, width } = place(index);
          return (
            <g key={bar.id}>
              {(!draw || showKey) && <rect x={x} y={y(bar.value)} width={width} height={Math.max(0, y(0) - y(bar.value))} className={draw ? 'bar key' : 'bar'} />}
              <text x={x + width / 2} y={CHART.height - CHART.bottom / 2} className="name" textAnchor="middle" dominantBaseline="central">{draw ? <DrawnWords at={`pair:${bar.id}:left`} text={bar.label} /> : <OpenedText at={`pair:${bar.id}:left`} value={bar.label} drawn><DrawnWords at={`pair:${bar.id}:left`} text={bar.label} /></OpenedText>}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
  if (!draw) return chart;
  return (
    <>
      {/* The values the pupil draws from, in the paper's direction. */}
      <table className="fill-table chart-data">
        <tbody>
          <tr>{bars.map((bar) => <th key={bar.id} dir="auto"><OpenedText at={`pair:${bar.id}:left`} value={bar.label}><Words at={`pair:${bar.id}:left`} text={bar.label} /></OpenedText></th>)}</tr>
          <tr>{bars.map((bar) => <td key={bar.id} dir="ltr"><OpenedText at={`pair:${bar.id}:right`} value={bar.typed}><Words at={`pair:${bar.id}:right`} text={bar.typed} /></OpenedText></td>)}</tr>
        </tbody>
      </table>
      {chart}
    </>
  );
}

/**
 * A shape from the bank, drawn by the paper at its printed size: the faces
 * lightly shaded, hidden edges dashed, measures and letters set off its
 * sides. It carries its own colours and type, so it draws the same in the
 * editor, on the paper and in the print frame.
 */
export function ShapeFigure({ shape }: { shape: ExamPaperShape }) {
  const drawing = drawShape(shape);
  if (!drawing.width) return null;
  const font = 'Arial, sans-serif';
  return (
    <svg className="shape-figure" width={`${drawing.width}mm`} height={`${drawing.height}mm`} viewBox={`0 0 ${drawing.width} ${drawing.height}`} role="img">
      {drawing.faces.map((d, index) => <path key={`f${index}`} d={d} fill="#eef0f3" stroke="none" />)}
      {drawing.hidden.map((d, index) => <path key={`h${index}`} d={d} fill="none" stroke="#111" strokeWidth={0.28} strokeDasharray="1.2 0.9" />)}
      {drawing.lines.map((d, index) => <path key={`l${index}`} d={d} fill="none" stroke="#111" strokeWidth={0.35} strokeLinejoin="round" strokeLinecap="round" />)}
      {drawing.marks.map((d, index) => <path key={`m${index}`} d={d} fill="none" stroke="#111" strokeWidth={0.25} />)}
      {drawing.dots.map((dot, index) => <circle key={`d${index}`} cx={dot.x} cy={dot.y} r={0.45} fill="#111" />)}
      {drawing.texts.map((text, index) => (
        <text key={`t${index}`} x={text.x} y={text.y} textAnchor="middle" dominantBaseline="central" fill="#111" fontFamily={font}
          fontSize={text.corner ? SHAPE_STYLE.cornerFont : SHAPE_STYLE.measureFont} fontWeight={text.corner ? 700 : 400}>{text.text}</text>
      ))}
    </svg>
  );
}
