'use client';

import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Eraser, Info, Plus, Slash, Type, Undo2 } from 'lucide-react';
import { cn, SimpleTooltip } from 'najm-kit';
import type { ExamPaperFigure } from '@sms/contracts';
import { mirrorShapes, nextLabel, nextLineName, parseShapes, writeShapes, type FigurePoint, type FigureShape } from '../config/paperMath';
import { ShapeMarks } from './PaperMath';
import { usePartTranslation } from './partLanguage';

type Node = { x: number; y: number };
/** A point being dragged: where it was taken from, and where it is now. */
type Drag = { from: Node; to: Node };

const same = (a: Node, b: Node) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
/** The point already drawn on a corner, the first found. */
const pointAt = (shapes: readonly FigureShape[], node: Node) =>
  shapes.flatMap((shape) => shape.points).find((point) => same(point, node));

/** The shapes with the point taken at `from` moved to `to`: every shape that shares it, as it is one point. */
function moved(shapes: readonly FigureShape[], from: Node, to: Node): FigureShape[] {
  const taken = pointAt(shapes, from);
  if (!taken) return [...shapes];
  return shapes.map((shape) => ({
    ...shape,
    points: shape.points.map((point) => ((taken.label ? point.label === taken.label : point === taken) ? { ...point, x: to.x, y: to.y } : point)),
  }));
}

/** One square on screen, in pixels, at most: a small figure is not blown up. */
const SQUARE_PX = 24;
const TOOL = 'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40';

function Tool({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
        className={cn(TOOL, pressed && 'bg-muted text-foreground')}>{children}</button>
    </SimpleTooltip>
  );
}

/**
 * The figure's squares to draw on. A click on a corner places a point, named
 * A, B, C… in turn, and joins it to the one before; a click on the shape's
 * first point closes it. A point is dragged to move it, every shape sharing
 * it following; Backspace or a right click takes the last point back, Escape
 * ends a shape left open (a segment, an angle). « (d) » makes the segment
 * being drawn a line named (d), drawn across the frame, or else the next two
 * clicks one. What is drawn is written to
 * the shapes' text, which stays the figure's one record and can be corrected
 * by hand (`onText` shows it): the drawing waits while a line of it cannot be read.
 */
export function FigureCanvas({ figure, onShapes, textShown, onText }: {
  figure: ExamPaperFigure;
  onShapes: (text: string) => void;
  textShown: boolean;
  onText: () => void;
}) {
  const { t } = usePartTranslation();
  const { columns, rows, axis, grid, mirror } = figure;
  const { shapes, errors } = useMemo(() => parseShapes(figure.shapes), [figure.shapes]);
  const svg = useRef<SVGSVGElement>(null);
  // The shape being drawn: still open, the next click adds to it.
  const [drawing, setDrawing] = useState<number | null>(null);
  const [hover, setHover] = useState<Node | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // The next two clicks draw a line (d): set by « (d) » with no shape open.
  const [lineNext, setLineNext] = useState(false);
  const readable = errors.length === 0;
  const active = drawing !== null && shapes[drawing] && !shapes[drawing].closed ? drawing : null;
  // The shape « (d) » makes a line: the one being drawn, when it has two points. A shape drawn before is left alone.
  const lineTarget = active !== null && shapes[active].points.length === 2 ? active : null;
  const shown = drag ? moved(shapes, drag.from, drag.to) : shapes;

  const write = (next: FigureShape[]) => onShapes(writeShapes(next));
  const nodeAt = (event: PointerEvent<SVGSVGElement>): Node | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const place = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: Math.min(columns, Math.max(0, Math.round(place.x))), y: Math.min(rows, Math.max(0, Math.round(place.y))) };
  };

  // A line's point loses its name, unless another shape uses that point.
  const unnamed = (point: FigurePoint, index: number) =>
    shapes.some((shape, at) => at !== index && shape.points.some((other) => other.label && other.label === point.label)) ? point : { ...point, label: '' };

  const place = (node: Node) => {
    const existing = pointAt(shapes, node);
    // A line's points go unnamed, a point already named keeps its name.
    const point: FigurePoint = existing?.label ? existing : { label: lineNext ? '' : nextLabel(shapes), x: node.x, y: node.y };
    if (lineNext && active !== null) {
      const current = shapes[active];
      const start = current.points[current.points.length - 1];
      if (same(start, node)) return;
      write(shapes.map((shape, index) => (index === active ? { ...shape, points: [unnamed(start, index), point], name: nextLineName(shapes) } : shape)));
      setDrawing(null);
      setLineNext(false);
      return;
    }
    if (active === null) {
      write([...shapes, { points: [point], closed: false }]);
      setDrawing(shapes.length);
      return;
    }
    const current = shapes[active];
    const first = current.points[0];
    const last = current.points[current.points.length - 1];
    if (same(last, node)) return;
    if (current.points.length > 2 && same(first, node)) {
      write(shapes.map((shape, index) => (index === active ? { ...shape, closed: true } : shape)));
      setDrawing(null);
      return;
    }
    write(shapes.map((shape, index) => (index === active ? { ...shape, points: [...shape.points, point] } : shape)));
  };

  // « (d) »: the segment being drawn becomes a line, its points unnamed unless another shape uses them.
  const toggleLine = () => {
    if (lineTarget === null) {
      setLineNext(!lineNext);
      // A first point already placed is the line's start; a longer shape ends here.
      if (active !== null && shapes[active].points.length !== 1) setDrawing(null);
      return;
    }
    write(shapes.map((shape, at) => (at === lineTarget ? { ...shape, name: nextLineName(shapes), points: shape.points.map((point) => unnamed(point, at)) } : shape)));
    setDrawing(null);
    setLineNext(false);
  };

  // The last point taken back: from the shape being drawn, or else the last shape, a closed one reopened first.
  const takeBack = () => {
    if (!shapes.length) return;
    const index = active ?? shapes.length - 1;
    const shape = shapes[index];
    if (shape.closed) {
      write(shapes.map((item, at) => (at === index ? { ...item, closed: false } : item)));
      setDrawing(index);
      return;
    }
    const points = shape.points.slice(0, -1);
    // A line down to one point is a point again, its name gone.
    write(points.length ? shapes.map((item, at) => (at === index ? (points.length < 2 ? { points, closed: false } : { ...item, points }) : item)) : shapes.filter((_, at) => at !== index));
    setDrawing(points.length ? index : null);
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!readable || event.button !== 0) return;
    const node = nodeAt(event);
    if (!node) return;
    // Focused without scrolling: the panel moving under the pointer would shift the next point.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    setDrag({ from: node, to: node });
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const node = nodeAt(event);
    setHover(node);
    if (drag && node && !same(node, drag.to) && pointAt(shapes, drag.from)) setDrag({ ...drag, to: node });
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(null);
    // A point dragged elsewhere moves; a press without moving is a click on the corner.
    if (!same(drag.from, drag.to)) write(moved(shapes, drag.from, drag.to));
    else place(drag.from);
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Backspace' || event.key === 'Delete') { event.preventDefault(); takeBack(); }
    if (event.key === 'Escape' && (active !== null || lineNext)) { event.preventDefault(); event.stopPropagation(); setDrawing(null); setLineNext(false); }
  };

  const tip = active !== null ? shown[active]?.points.at(-1) : undefined;
  const closable = active !== null && shown[active].points.length > 2 ? shown[active].points[0] : undefined;
  const lines: ReactNode[] = [];
  for (let x = 1; x < columns; x++) lines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={rows} />);
  for (let y = 1; y < rows; y++) lines.push(<line key={`y${y}`} x1={0} y1={y} x2={columns} y2={y} />);

  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-end gap-0.5">
        {/* How to draw, on hover: the form stays a grid and its tools. */}
        <SimpleTooltip content={t('examPaper.question.figureDrawHint')}>
          <span tabIndex={0} aria-label={t('examPaper.question.figureDrawHint')} className="me-auto flex size-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground">
            <Info className="size-4" aria-hidden />
          </span>
        </SimpleTooltip>
        <Tool label={t('examPaper.question.figureLine')} onClick={toggleLine} disabled={!readable}
          pressed={lineNext}>
          <Slash className="size-4" aria-hidden />(d)
        </Tool>
        <Tool label={t('examPaper.question.figureNewShape')} onClick={() => { setDrawing(null); setLineNext(false); }} disabled={active === null}>
          <Plus className="size-4" aria-hidden />{t('examPaper.question.figureNewShape')}
        </Tool>
        <Tool label={t('examPaper.question.figureUndoPoint')} onClick={takeBack} disabled={!readable || !shapes.length}>
          <Undo2 className="size-4" aria-hidden />
        </Tool>
        <Tool label={t('examPaper.question.figureClear')} onClick={() => { write([]); setDrawing(null); }} disabled={!readable || !shapes.length}>
          <Eraser className="size-4" aria-hidden />
        </Tool>
        <Tool label={t('examPaper.question.figureAsText')} onClick={onText} pressed={textShown}>
          <Type className="size-4" aria-hidden />
        </Tool>
      </div>
      {!readable && <p className="text-xs font-medium text-destructive">{t('examPaper.question.figureTextBroken')}</p>}
      <div dir="ltr" className="overflow-x-auto rounded-md border bg-white p-2 dark:bg-background">
        <svg ref={svg} role="application" aria-label={t('examPaper.question.figureDrawing')} tabIndex={0}
          viewBox={`-0.5 -0.5 ${columns + 1} ${rows + 1}`}
          style={{ width: '100%', maxWidth: (columns + 1) * SQUARE_PX, minWidth: (columns + 1) * 12 }}
          className={cn('mx-auto block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50', readable ? 'cursor-crosshair' : 'cursor-not-allowed opacity-60')}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerLeave={() => setHover(null)} onKeyDown={onKeyDown}
          onContextMenu={(event) => { event.preventDefault(); if (readable) takeBack(); }}>
          <rect x={0} y={0} width={columns} height={rows} className="fill-none stroke-foreground/60 [stroke-width:0.06]" />
          {/* The paper's grid, or fainter where it prints none: the corners stay there to click. */}
          <g className={cn('[stroke-width:0.035]', grid ? 'stroke-foreground/25' : 'stroke-foreground/10 [stroke-dasharray:0.1_0.15]')}>{lines}</g>
          {axis !== null && axis > 0 && axis < columns && (
            <>
              <line x1={axis} y1={0} x2={axis} y2={rows} className="stroke-foreground [stroke-width:0.13]" />
              <text x={axis + 0.25} y={0.85} className="fill-foreground text-[0.72px] font-bold">(D)</text>
            </>
          )}
          {mirror && axis !== null && (
            <ShapeMarks shapes={mirrorShapes(shown, axis)} columns={columns} rows={rows} line="fill-none stroke-green-600/60 [stroke-width:0.09] [stroke-dasharray:0.3_0.2]"
              label="fill-green-600/70 text-[0.72px] font-bold" dot="fill-green-600/70" />
          )}
          <ShapeMarks shapes={shown} columns={columns} rows={rows} line="fill-none stroke-foreground [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:0.09]"
            label="fill-foreground text-[0.72px] font-bold" dot="fill-foreground" />
          {tip && hover && !drag && !same(tip, hover) && (
            <line x1={tip.x} y1={tip.y} x2={hover.x} y2={hover.y} className="stroke-primary [stroke-dasharray:0.25_0.2] [stroke-width:0.07]" />
          )}
          {shown.flatMap((shape) => shape.points).map((point, index) => (
            <circle key={index} cx={point.x} cy={point.y} r={0.16} className="fill-background stroke-primary [stroke-width:0.06]" />
          ))}
          {closable && <circle cx={closable.x} cy={closable.y} r={0.32} className="fill-primary/15 stroke-primary [stroke-width:0.05]" />}
          {hover && readable && <circle cx={hover.x} cy={hover.y} r={0.2} className="pointer-events-none fill-primary/40" />}
        </svg>
      </div>
    </div>
  );
}
