'use client';

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { CaseUpper, Eraser, MousePointer2, Move, Pencil, Plus, Settings2, Spline, SquareDashed, Trash2, Type, Undo2 } from 'lucide-react';
import { cn, Popover, PopoverContent, PopoverTrigger, SimpleTooltip } from 'najm-kit';
import { EXAM_PAPER_LIMITS, type ExamPaperFigure } from '@sms/contracts';
import { ASKED_TEXT } from '../adapter/nativeWords';
import {
  axisSegment, FIGURE_TEXT_MAX, figureAxis, figureShapes, isNote, keptOnFrame, mirrorShapes, nextLabel, noteBox, POINT_LABEL, shapeAt, shifted,
  simplifyStroke, writeShapes, type FigurePoint, type FigureShape,
} from '../config/paperMath';
import { ShapeMarks } from './PaperMath';
import { usePartTranslation } from './partLanguage';

type Node = { x: number; y: number };
/**
 * What is being dragged, from where to where (the corners under the pointer):
 * a point; words, taken anywhere on them (`note`, their shape's index, which
 * follow the pointer from `grab`); or with « Déplacer » a whole shape (`shape`).
 */
type Drag = { from: Node; to: Node; note?: number; grab?: Node; shape?: number };
/** What the clicks draw on: the paper the pupil gets, or what only the answer key adds. */
export type FigureLayer = 'paper' | 'key';
/** The figure's two texts of shapes: the paper's, and the answer key's. */
export type FigureShapesChange = Partial<Pick<ExamPaperFigure, 'shapes' | 'keyShapes'>>;
/**
 * What a press on the squares does: place points joined into a shape, draw
 * by hand, move a whole shape or words (and pick one to delete), or write.
 */
type CanvasTool = 'select' | 'points' | 'pen' | 'move' | 'text';

const same = (a: Node, b: Node) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
/** The shapes made of points on the corners: not words, not strokes drawn by hand. */
const cornered = (shapes: readonly FigureShape[]) => shapes.filter((shape) => !isNote(shape) && !shape.free);
/** The point already drawn on a corner, the first found. */
const pointAt = (shapes: readonly FigureShape[], node: Node) =>
  cornered(shapes).flatMap((shape) => shape.points).find((point) => same(point, node));
const labelsOf = (shapes: readonly FigureShape[]) => new Set(shapes.flatMap((shape) => shape.points.map((point) => point.label)).filter(Boolean));

/** The shapes with the point `taken` moved to `to`: every shape that shares it, as it is one point. */
function moved(shapes: readonly FigureShape[], taken: FigurePoint, to: Node): FigureShape[] {
  return shapes.map((shape) => ({
    ...shape,
    points: shape.points.map((point) => ((taken.label ? point.label === taken.label : point === taken) ? { ...point, x: to.x, y: to.y } : point)),
  }));
}

/**
 * Words being typed over the drawing: new ones at a corner, words written
 * before (the index of their shape on the layer drawn on), or a point's new
 * name. `left` and `top` place the field over the corner, in pixels.
 */
type Editing = { node: Node; value: string; left: number; top: number }
  & ({ kind: 'new' } | { kind: 'note'; index: number } | { kind: 'point'; point: FigurePoint });

/** Kept on this device: whether new points are named A, B, C… */
const NAMING_KEY = 'sms.examPaper.figureNaming';
function readNaming() {
  try { return typeof window === 'undefined' || window.localStorage.getItem(NAMING_KEY) !== '0'; } catch { return true; }
}
function keepNaming(on: boolean) {
  try { window.localStorage.setItem(NAMING_KEY, on ? '1' : '0'); } catch { /* Storage refused: the next figure names its points again. */ }
}

/** Where a question begins on the sheet: at its words, when they are the document's own text over the rest of it. */
function topOf(question: HTMLElement) {
  const words = question.closest('.ne-extension')?.previousElementSibling;
  return (words?.matches(ASKED_TEXT) ? words : question).getBoundingClientRect().top;
}

/** One square on screen, in pixels, at least: the drawing takes the whole width, and scrolls past this. */
const MIN_SQUARE_PX = 12;
const TOOL = 'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40';
/** A stroke takes a point each time the pen has gone this far, in squares, before it is thinned. */
const PEN_STEP = 0.12;

/**
 * Tools of a question on the paper (a figure's, a table's): fixed just above
 * the question at its end side, as its dark bar would be, so its words stay
 * free to click and type in; at the screen's own size, following it as the
 * paper scrolls, zooms or is laid out again, and gone while it is out of sight.
 * `target` names what it floats over where no `frame` is at hand.
 */
export function FloatingBar({ frame, target, children }: { frame?: RefObject<HTMLDivElement | null>; target?: () => HTMLElement | null; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const over = useRef(target);
  useLayoutEffect(() => { over.current = target; });
  useLayoutEffect(() => {
    let frameId = 0;
    const follow = () => {
      const question = over.current ? over.current() : frame?.current?.closest<HTMLElement>('[data-question]') ?? frame?.current;
      const box = question?.getBoundingClientRect();
      const own = bar.current;
      if (box && own && question) {
        // Kept on najm-editor's desk: never over its ribbon.
        const desk = question.closest('.ne-desk')?.getBoundingClientRect();
        const [head, foot] = desk ? [desk.top, desk.bottom] : [0, window.innerHeight];
        // Never over the question after it: gone once what is left of its own is not as tall.
        const seen = box.bottom > head + 8 + own.offsetHeight && box.top < foot;
        const top = Math.max(head + 8, topOf(question) - own.offsetHeight - 6);
        // Its end side: the right of a French question, the left of an Arabic one, where its words do not start.
        const end = question.getAttribute('dir') === 'rtl' ? box.left : box.right - own.offsetWidth;
        const left = Math.min(window.innerWidth - own.offsetWidth - 8, Math.max(8, end));
        setPlace((current) => (!seen ? null : current && Math.abs(current.top - top) < 0.5 && Math.abs(current.left - left) < 0.5 ? current : { top, left }));
      } else if (!question) setPlace(null);
      frameId = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frameId);
  }, [frame]);
  return (
    <div ref={bar} data-keep-panel="" data-floating-bar="" role="toolbar" className={cn('fixed z-40 rounded-lg border bg-card p-1.5 shadow-lg', !place && 'invisible')}
      style={{ top: place?.top ?? 0, left: place?.left ?? 0 }}>
      {children}
    </div>
  );
}

function Tool({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
        className={cn(TOOL, pressed && 'bg-muted text-foreground')}>{children}</button>
    </SimpleTooltip>
  );
}

const TOOLS: ReadonlyArray<{ tool: CanvasTool; icon: typeof Spline; label: string; hint: string }> = [
  { tool: 'select', icon: MousePointer2, label: 'figureToolSelect', hint: 'figureToolSelectHint' },
  { tool: 'points', icon: Spline, label: 'figureToolPoints', hint: 'figureToolPointsHint' },
  { tool: 'pen', icon: Pencil, label: 'figureToolPen', hint: 'figureToolPenHint' },
  { tool: 'move', icon: Move, label: 'figureToolMove', hint: 'figureToolMoveHint' },
  { tool: 'text', icon: Type, label: 'figureTextShort', hint: 'figureText' },
];

/**
 * The figure's squares to draw on, with four tools. « Points »: a click on a
 * corner places a point, named A, B, C… in turn, and joins it to the one
 * before; a click on the shape's first point closes it; a point is dragged to
 * move it, every shape sharing it following; Backspace or a right click takes
 * the last point back, Escape ends a shape left open (a segment, an angle).
 * « Crayon » draws by hand, a stroke thinned as it is kept. « Déplacer »
 * drags a whole shape, a stroke or words, and picks one for Delete to take
 * off. « Texte » writes words where the next click falls ("3 cm"), changes
 * words written before, or renames the point clicked; words are dragged
 * anywhere on them with any tool but the pen. A line (d) a paper already has
 * stays drawn across the frame. On the « key » layer the tools draw what only
 * the answer key prints, in green: a height, the half to complete. A point of
 * the paper clicked there keeps its name, and stays where the paper puts it.
 * What is drawn is written to the shapes' texts, the figure's one record: the
 * drawing waits while a line of either cannot be read, and those lines can be
 * taken out.
 */
export function FigureCanvas({ figure, onShapes, layer, onLayer, settings, paper }: {
  figure: ExamPaperFigure;
  /**
   * Drawn on the paper itself, at its printed size (`square`, mm a square), in place of the printed figure: its tools
   * float just above it, unscaled by the paper's zoom, and `extra` ends them (the question's form, letting it go).
   */
  paper?: { square: number; extra?: ReactNode };
  /** The figure's settings (squares, size, axis), behind the last tool: the drawing keeps the room. */
  settings?: ReactNode;
  /** `undoable` when the drawing is cleared: Undo brings it back. */
  onShapes: (change: FigureShapesChange, options?: { undoable?: boolean }) => void;
  layer: FigureLayer;
  onLayer: (layer: FigureLayer) => void;
}) {
  const { t, words } = usePartTranslation();
  const { columns, rows, grid, mirror } = figure;
  const frameSize = { columns, rows };
  const read = useMemo(() => figureShapes(figure), [figure]);
  const onKey = layer === 'key';
  // The layer the clicks draw on, and the other one, shown to draw against.
  const shapes = onKey ? read.keyShapes : read.shapes;
  const others = onKey ? read.shapes : read.keyShapes;
  // A change to the layer drawn on, or to the other one.
  const changeOf = (text: string, other = false): FigureShapesChange => (onKey !== other ? { keyShapes: text } : { shapes: text });
  const svg = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<CanvasTool>('points');
  // New points named A, B, C… in turn, or left unnamed: the teacher's choice, kept on this device.
  const [naming, setNaming] = useState(readNaming);
  const toggleNaming = () => { setNaming(!naming); keepNaming(!naming); };
  // The shape being drawn: still open, the next click adds to it.
  const [drawing, setDrawing] = useState<number | null>(null);
  const [hover, setHover] = useState<Node | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // The stroke the pen is drawing, in squares, not yet thinned.
  const [stroke, setStroke] = useState<Node[] | null>(null);
  // With « Déplacer », the shape picked: Delete takes it off.
  const [picked, setPicked] = useState<number | null>(null);
  // The drawing went past what a figure holds: the last stroke or words were not kept.
  const [full, setFull] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  // Escape drops the words: the field's blur, as it goes, must not keep them.
  const dropped = useRef(false);
  const readable = read.errors.length === 0 && read.keyErrors.length === 0;
  const active = tool === 'points' && drawing !== null && shapes[drawing] && !shapes[drawing].closed ? drawing : null;
  // A shape picked with « Sélection » or « Déplacer »: its own actions, and Delete, act on it.
  const picking = tool === 'move' || tool === 'select';
  const selected = picking && picked !== null && picked < shapes.length ? picked : null;
  // The paper's points stay where the paper puts them: on the key, only the key's own are moved.
  const paperLabels = useMemo(() => labelsOf(read.shapes), [read.shapes]);
  const holdsPaper = (shape: FigureShape) => onKey && shape.points.some((point) => point.label && paperLabels.has(point.label));
  const draggable = (node: Node) => {
    const point = pointAt(shapes, node);
    return point && !(onKey && point.label && paperLabels.has(point.label)) ? point : undefined;
  };
  const takenOf = (current: Drag) => (current.note !== undefined ? shapes[current.note]?.points[0] : current.shape !== undefined ? undefined : draggable(current.from));
  const taken = drag && !same(drag.from, drag.to) ? takenOf(drag) : undefined;
  // A whole shape being moved, and by how much: whole squares, kept on the frame.
  const carried = drag?.shape !== undefined ? shapes[drag.shape] : undefined;
  const offset = carried && drag ? keptOnFrame(carried, drag.to.x - drag.from.x, drag.to.y - drag.from.y, frameSize) : null;
  const carrying = carried && offset && (offset.x !== 0 || offset.y !== 0) ? carried : undefined;
  const shift = (list: readonly FigureShape[]) => (carrying && offset ? shifted(list, carrying, offset.x, offset.y) : taken && drag ? moved(list, taken, drag.to) : list);
  const shown = shift(shapes);
  const shownOthers = shift(others);

  // A layer's shapes kept, unless they would be more than a figure holds.
  const write = (next: FigureShape[], options?: { undoable?: boolean }) => {
    const text = writeShapes(next);
    if (text.length > EXAM_PAPER_LIMITS.shapes) { setFull(true); return; }
    setFull(false);
    onShapes(changeOf(text), options);
  };
  const exactAt = (event: PointerEvent<SVGSVGElement>): Node | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const place = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: Math.min(columns, Math.max(0, place.x)), y: Math.min(rows, Math.max(0, place.y)) };
  };
  const nodeAt = (event: PointerEvent<SVGSVGElement>): Node | null => {
    const place = exactAt(event);
    return place && { x: Math.round(place.x), y: Math.round(place.y) };
  };
  // The words under the pointer, the last written first.
  const noteAt = (place: Node) => {
    for (let index = shapes.length - 1; index >= 0; index--) {
      if (!isNote(shapes[index])) continue;
      const box = noteBox(shapes[index]);
      if (place.x >= box.left && place.x <= box.right && place.y >= box.top && place.y <= box.bottom) return index;
    }
    return -1;
  };

  const place = (node: Node) => {
    // A point of either layer keeps its name: the key's height starts from the paper's A.
    const existing = pointAt(shapes, node) ?? pointAt(others, node);
    const point: FigurePoint = existing?.label ? existing : { label: naming ? nextLabel([...shapes, ...others]) : '', x: node.x, y: node.y };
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

  // The last point taken back: from the shape being drawn, or else the last shape, a closed one reopened first.
  // A stroke or words go whole.
  const takeBack = () => {
    if (!shapes.length) return;
    const index = active ?? shapes.length - 1;
    const shape = shapes[index];
    if (shape.free || isNote(shape)) { write(shapes.filter((_, at) => at !== index)); setDrawing(null); return; }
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

  // The shape picked with « Déplacer » closed into a polygon, or opened back into a line.
  const pickedCornered = selected !== null && !isNote(shapes[selected]) && !shapes[selected].free && shapes[selected].points.length > 2;
  const togglePickedClosed = () => {
    if (selected === null) return;
    write(shapes.map((shape, at) => (at === selected ? { ...shape, closed: !shape.closed } : shape)));
  };

  // The shape picked with « Déplacer » taken off; Undo brings it back.
  const removePicked = () => {
    if (selected === null) return;
    write(shapes.filter((_, at) => at !== selected), { undoable: true });
    setPicked(null);
  };

  const reset = () => {
    setDrawing(null);
    setEditing(null);
    setPicked(null);
    setStroke(null);
  };
  const switchLayer = (next: FigureLayer) => { reset(); onLayer(next); };
  const switchTool = (next: CanvasTool) => { reset(); setTool(next); };

  // The field over a corner: on words written there, on a named point to rename it, or for new words.
  const openText = (node: Node) => {
    const matrix = svg.current?.getScreenCTM();
    const box = frame.current;
    if (!matrix || !box) return;
    const screen = new DOMPoint(node.x, node.y).matrixTransform(matrix);
    const outer = box.getBoundingClientRect();
    dropped.current = false;
    // On the paper the frame is zoomed with it: the field's place is in its own, unzoomed pixels.
    const scale = box.offsetWidth ? outer.width / box.offsetWidth : 1;
    const place = { node, left: (screen.x - outer.left) / scale + box.scrollLeft, top: (screen.y - outer.top) / scale + box.scrollTop };
    const note = shapes.findIndex((shape) => isNote(shape) && same(shape.points[0], node));
    if (note >= 0) { setEditing({ ...place, kind: 'note', index: note, value: shapes[note].text ?? '' }); return; }
    const point = cornered(shapes).flatMap((shape) => shape.points).find((item) => same(item, node))
      ?? cornered(others).flatMap((shape) => shape.points).find((item) => item.label && same(item, node));
    if (point) { setEditing({ ...place, kind: 'point', point, value: point.label }); return; }
    setEditing({ ...place, kind: 'new', value: '' });
  };

  // A point's new name: a letter first, and no other point's; emptied, the point goes unnamed.
  const allLabels = labelsOf([...shapes, ...others]);
  const nameRefused = editing?.kind === 'point' && editing.value.trim() !== ''
    && (!POINT_LABEL.test(editing.value.trim()) || (editing.value.trim() !== editing.point.label && allLabels.has(editing.value.trim())));

  const commitText = () => {
    if (!editing || dropped.current) return;
    const value = editing.value.trim().slice(0, FIGURE_TEXT_MAX);
    setEditing(null);
    if (editing.kind === 'new') {
      if (value) write([...shapes, { points: [{ label: '', x: editing.node.x, y: editing.node.y }], closed: false, text: value }]);
      return;
    }
    if (editing.kind === 'note') {
      // Emptied, the words are taken off.
      write(value ? shapes.map((shape, at) => (at === editing.index ? { ...shape, text: value } : shape)) : shapes.filter((_, at) => at !== editing.index));
      return;
    }
    if (nameRefused || value === editing.point.label) return;
    // One point by its name, on both layers; an unnamed one is only the one clicked.
    const old = editing.point;
    const renamed = (list: readonly FigureShape[]) => list.map((shape) => ({
      ...shape,
      points: shape.points.map((point) => ((old.label ? point.label === old.label : point === old) ? { ...point, label: value } : point)),
    }));
    const shared = old.label !== '' && labelsOf(others).has(old.label);
    const inShapes = shapes.some((shape) => shape.points.includes(old)) || (old.label !== '' && labelsOf(shapes).has(old.label));
    onShapes({
      ...(inShapes ? changeOf(writeShapes(renamed(shapes))) : {}),
      ...(shared || !inShapes ? changeOf(writeShapes(renamed(others)), true) : {}),
    });
  };

  // Lines that cannot be read taken out, the rest kept as drawn: the drawing works again.
  const dropBroken = () => onShapes({ shapes: writeShapes(read.shapes), keyShapes: writeShapes(read.keyShapes) }, { undoable: true });

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!readable || event.button !== 0) return;
    const exact = exactAt(event);
    const node = nodeAt(event);
    if (!exact || !node) return;
    // Focused without scrolling: the panel moving under the pointer would shift the next point.
    event.preventDefault();
    if (pressedTwice(event, node)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    if (tool === 'pen') { setStroke([exact]); return; }
    if (tool === 'move') {
      const index = shapeAt(shapes, exact, frameSize);
      setPicked(index >= 0 ? index : null);
      // A key's shape that holds a paper point is picked, never moved: the paper's point stays.
      if (index >= 0 && !holdsPaper(shapes[index])) setDrag({ from: node, to: node, shape: index });
      return;
    }
    const note = noteAt(exact);
    if (note >= 0) {
      const at = shapes[note].points[0];
      setDrag({ from: { x: at.x, y: at.y }, to: { x: at.x, y: at.y }, note, grab: node });
      return;
    }
    // « Sélection » never draws: a point is taken to move exactly where it is, else the line or shape under it is picked.
    if (tool === 'select') {
      if (draggable(node)) { setPicked(null); setDrag({ from: node, to: node }); return; }
      const index = shapeAt(shapes, exact, frameSize);
      setPicked(index >= 0 ? index : null);
      return;
    }
    setDrag({ from: node, to: node });
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (stroke) {
      const exact = exactAt(event);
      const last = stroke[stroke.length - 1];
      if (exact && Math.hypot(exact.x - last.x, exact.y - last.y) >= PEN_STEP) setStroke([...stroke, exact]);
      return;
    }
    const node = nodeAt(event);
    setHover(node);
    if (!drag || !node) return;
    if (drag.shape !== undefined) { if (!same(node, drag.to)) setDrag({ ...drag, to: node }); return; }
    // Words follow the pointer by as much as it moved, kept inside the frame.
    const to = drag.grab
      ? { x: Math.min(columns, Math.max(0, drag.from.x + node.x - drag.grab.x)), y: Math.min(rows, Math.max(0, drag.from.y + node.y - drag.grab.y)) }
      : node;
    if (!same(to, drag.to) && takenOf(drag)) setDrag({ ...drag, to });
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (stroke) {
      // Kept thinned; a tap without drawing leaves nothing.
      const points = simplifyStroke(stroke);
      setStroke(null);
      if (points.length > 1) write([...shapes, { points, closed: false, free: true }]);
      return;
    }
    if (!drag) return;
    setDrag(null);
    if (drag.shape !== undefined) {
      if (!carrying || !offset) return;
      const shared = labelsOf(others).size > 0 && carrying.points.some((point) => point.label && labelsOf(others).has(point.label));
      onShapes({ ...changeOf(writeShapes(shifted(shapes, carrying, offset.x, offset.y))), ...(shared ? changeOf(writeShapes(shifted(others, carrying, offset.x, offset.y)), true) : {}) });
      return;
    }
    // A point dragged elsewhere moves, on both layers when they share it; a press without moving is a click on the corner.
    // A click on words opens them to change, with or without « Texte ».
    if (!taken) {
      if (tool === 'text' || drag.note !== undefined) openText(drag.from);
      else if (tool !== 'select') place(drag.from);
      return;
    }
    const shared = taken.label !== '' && labelsOf(others).has(taken.label);
    onShapes({ ...changeOf(writeShapes(moved(shapes, taken, drag.to))), ...(shared ? changeOf(writeShapes(moved(others, taken, drag.to)), true) : {}) });
  };
  // A point pressed twice quickly, with any tool: its name to change, or to empty so it goes unnamed. The first press,
  // which drew a point there, is taken back. Told by the presses themselves: the browser's double-click does not come,
  // each press keeping the page from scrolling.
  const lastPress = useRef<{ at: number; node: Node } | null>(null);
  const pointHere = (node: Node) => cornered([...shapes, ...others]).flatMap((shape) => shape.points).some((point) => same(point, node));
  const pressedTwice = (event: PointerEvent<SVGSVGElement>, node: Node) => {
    const before = lastPress.current;
    lastPress.current = { at: event.timeStamp, node };
    if (!before || event.timeStamp - before.at > 450 || !same(before.node, node) || !pointHere(node)) return false;
    lastPress.current = null;
    if (tool === 'points' && active !== null) {
      const last = shapes[active].points.at(-1);
      if (last && same(last, node)) takeBack();
    }
    openText(node);
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      if (selected !== null) removePicked(); else takeBack();
    }
    // With « Sélection », Escape lets go of the shape picked, the tool kept; with the others it goes back to « Points ».
    if (event.key === 'Escape' && tool === 'select' && selected !== null) {
      event.preventDefault();
      event.stopPropagation();
      setPicked(null);
      return;
    }
    if (event.key === 'Escape' && tool !== 'select' && (active !== null || selected !== null || tool !== 'points')) {
      event.preventDefault();
      event.stopPropagation();
      switchTool('points');
    }
  };

  const paperShown = onKey ? shownOthers : shown;
  const keyShown = onKey ? shown : shownOthers;
  const axis = figureAxis(figure);
  const segment = axis && axisSegment(axis, columns, rows);
  const tip = active !== null ? shown[active]?.points.at(-1) : undefined;
  const closable = active !== null && shown[active].points.length > 2 ? shown[active].points[0] : undefined;
  const pickedShape = selected !== null ? shown[selected] : undefined;
  const lines: ReactNode[] = [];
  for (let x = 1; x < columns; x++) lines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={rows} />);
  for (let y = 1; y < rows; y++) lines.push(<line key={`y${y}`} x1={0} y1={y} x2={columns} y2={y} />);
  const ink = onKey ? 'stroke-green-600' : 'stroke-primary';
  const cursor = !readable ? 'cursor-not-allowed opacity-60' : tool === 'select' ? (drag ? 'cursor-grabbing' : 'cursor-default')
    : tool === 'text' ? 'cursor-text' : tool === 'move' ? (drag ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-crosshair';

  const textField = (
    <>
      {editing && (
        // Over the corner clicked: Enter or leaving it keeps the words, Escape drops them.
        <input autoFocus value={editing.value} maxLength={editing.kind === 'point' ? 8 : FIGURE_TEXT_MAX}
          dir="auto" aria-label={t(editing.kind === 'point' ? 'examPaper.question.figureRename' : 'examPaper.question.figureTextField')}
          aria-invalid={nameRefused || undefined}
          placeholder={editing.kind === 'point' ? t('examPaper.question.figureNoName') : t('examPaper.question.figureTextPlaceholder')}
          style={{ left: editing.left, top: editing.top }}
          className={cn('absolute z-10 h-7 -translate-x-1/2 -translate-y-1/2 rounded-md border bg-background px-2 text-sm shadow-md outline-none focus-visible:ring-2',
            editing.kind === 'point' ? 'w-16 text-center' : 'w-44', nameRefused ? 'border-destructive focus-visible:ring-destructive/40' : 'focus-visible:ring-ring/50')}
          onChange={(event) => setEditing({ ...editing, value: event.target.value })}
          onBlur={commitText}
          onKeyDown={(event) => {
            // Kept by the blur, once: Enter only leaves the field.
            if (event.key === 'Enter') { event.preventDefault(); if (!nameRefused) svg.current?.focus({ preventScroll: true }); }
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dropped.current = true; setEditing(null); svg.current?.focus({ preventScroll: true }); }
          }} />
      )}
    </>
  );
  // The layer on the start side, the tools in the middle, what acts on the drawing on the end side.
  const toolbarRow = (
        <div className="flex flex-wrap items-center gap-1">
          {/* On the paper the layer follows the answer key's view: no choice to make there. */}
          {!paper && <div className="flex flex-1 justify-start">
            {/* Which layer the clicks draw on: the pupil's paper, or the answer key alone, in green. */}
            <SimpleTooltip content={t('examPaper.question.figureLayerHint')}>
              <div role="radiogroup" aria-label={t('examPaper.question.figureLayer')} className="flex rounded-md border p-0.5">
                {(['paper', 'key'] as const).map((value) => (
                  <button key={value} type="button" role="radio" aria-checked={layer === value} onClick={() => switchLayer(value)}
                    className={cn('h-6 rounded px-2 text-xs font-medium text-muted-foreground hover:text-foreground',
                      layer === value && (value === 'key' ? 'bg-green-600/15 text-green-700 dark:text-green-400' : 'bg-muted text-foreground'))}>
                    {t(value === 'key' ? 'examPaper.question.figureLayerKey' : 'examPaper.question.figureLayerPaper')}
                  </button>
                ))}
              </div>
            </SimpleTooltip>
          </div>}
          {/* What a press on the squares does. */}
          <div role="radiogroup" aria-label={t('examPaper.question.figureTools')} className="flex rounded-md border p-0.5">
            {TOOLS.map(({ tool: value, icon: Icon, label, hint }) => (
              <SimpleTooltip key={value} content={t(`examPaper.question.${hint}`)}>
                <button type="button" role="radio" aria-checked={tool === value} disabled={!readable} onClick={() => switchTool(value)}
                  className={cn('flex h-6 items-center gap-1 rounded px-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
                    tool === value && 'bg-muted text-foreground')}>
                  <Icon className="size-3.5" aria-hidden />{t(`examPaper.question.${label}`)}
                </button>
              </SimpleTooltip>
            ))}
          </div>
          <div className="flex flex-1 items-center justify-end gap-0.5">
            {tool === 'points' && (
              <Tool label={t('examPaper.question.figureAutoNames')} onClick={toggleNaming} pressed={naming}>
                <CaseUpper className="size-4" aria-hidden />
              </Tool>
            )}
            {tool === 'points' && (
              <Tool label={t('examPaper.question.figureNewShape')} onClick={() => setDrawing(null)} disabled={active === null}>
                <Plus className="size-4" aria-hidden />
              </Tool>
            )}
            {picking && pickedCornered && (
              <Tool label={t(shapes[selected!].closed ? 'examPaper.question.figureOpenShape' : 'examPaper.question.figureCloseShape')} onClick={togglePickedClosed}>
                <SquareDashed className="size-4" aria-hidden />
              </Tool>
            )}
            {picking && (
              <Tool label={t('examPaper.question.figureDeleteShape')} onClick={removePicked} disabled={selected === null}>
                <Trash2 className="size-4" aria-hidden />
              </Tool>
            )}
            <Tool label={t('examPaper.question.figureUndoPoint')} onClick={takeBack} disabled={!readable || !shapes.length}>
              <Undo2 className="size-4" aria-hidden />
            </Tool>
            <Tool label={t(onKey ? 'examPaper.question.figureClearKey' : 'examPaper.question.figureClear')} onClick={() => { write([], { undoable: true }); reset(); }} disabled={!readable || !shapes.length}>
              <Eraser className="size-4" aria-hidden />
            </Tool>
            {settings && (
              <Popover>
                <SimpleTooltip content={t('examPaper.question.figureSettings')}>
                  <PopoverTrigger asChild>
                    <button type="button" aria-label={t('examPaper.question.figureSettings')} className={cn(TOOL, 'data-[state=open]:bg-muted data-[state=open]:text-foreground')}>
                      <Settings2 className="size-4" aria-hidden />
                    </button>
                  </PopoverTrigger>
                </SimpleTooltip>
                <PopoverContent {...words} align="end" className="w-80">{settings}</PopoverContent>
              </Popover>
            )}
            {paper?.extra}
          </div>
        </div>
  );
  const surface = (
    <svg ref={svg} role="application" aria-label={t('examPaper.question.figureDrawing')} tabIndex={0}
      viewBox={paper ? `0 0 ${columns} ${rows}` : `-0.5 -0.5 ${columns + 1} ${rows + 1}`}
      width={paper ? `${columns * paper.square}mm` : undefined} height={paper ? `${rows * paper.square}mm` : undefined}
      style={paper ? { overflow: 'visible' } : { width: '100%', minWidth: (columns + 1) * MIN_SQUARE_PX }}
      className={cn('mx-auto block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50', cursor)}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerLeave={() => setHover(null)} onKeyDown={onKeyDown}
      onClick={paper ? (event) => event.stopPropagation() : undefined}
      onContextMenu={(event) => { event.preventDefault(); if (readable) takeBack(); }}>
        <rect x={0} y={0} width={columns} height={rows} className="fill-none stroke-foreground/60 [stroke-width:0.06]" />
        {/* The paper's grid, or fainter where it prints none: the corners stay there to click. */}
        <g className={cn('[stroke-width:0.035]', grid ? 'stroke-foreground/25' : 'stroke-foreground/10 [stroke-dasharray:0.1_0.15]')}>{lines}</g>
        {segment && (
          <>
            <line x1={segment.from.x} y1={segment.from.y} x2={segment.to.x} y2={segment.to.y} className="stroke-foreground [stroke-width:0.13]" />
            <text x={segment.name.x} y={segment.name.y} textAnchor={segment.name.anchor} className="fill-foreground text-[0.72px] font-bold">(D)</text>
          </>
        )}
        {mirror && axis && (
          <ShapeMarks shapes={mirrorShapes(paperShown, axis)} columns={columns} rows={rows} line="fill-none stroke-green-600/60 [stroke-width:0.09] [stroke-dasharray:0.3_0.2]"
            label="fill-green-600/70 text-[0.72px] font-bold" dot="fill-green-600/70" />
        )}
        {/* The shape picked to move or delete, lit under its lines. */}
        {pickedShape && (isNote(pickedShape)
          ? (() => { const box = noteBox(pickedShape); return <rect x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top} rx={0.15} className={cn('fill-none [stroke-width:0.06] [stroke-dasharray:0.2_0.12]', ink)} />; })()
          : <ShapeMarks shapes={[{ ...pickedShape, points: pickedShape.points.map((point) => ({ ...point, label: '' })) }]} columns={columns} rows={rows}
            line={cn('fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:0.32] opacity-30', ink)} label="hidden" dot={onKey ? 'fill-green-600/30' : 'fill-primary/30'} />)}
        {/* The key's own lines: plain green while drawing them, faint while drawing the paper. */}
        <ShapeMarks shapes={keyShown} columns={columns} rows={rows}
          line={cn('fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:0.09]', onKey ? 'stroke-green-600' : 'stroke-green-600/45 [stroke-dasharray:0.3_0.2]')}
          label={cn('text-[0.72px] font-bold', onKey ? 'fill-green-700' : 'fill-green-600/50')} dot={onKey ? 'fill-green-700' : 'fill-green-600/50'} />
        <ShapeMarks shapes={paperShown} columns={columns} rows={rows} line="fill-none stroke-foreground [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:0.09]"
          label="fill-foreground text-[0.72px] font-bold" dot="fill-foreground" />
        {stroke && stroke.length > 1 && (
          <polyline points={stroke.map((point) => `${point.x},${point.y}`).join(' ')}
            className={cn('fill-none [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:0.09]', onKey ? 'stroke-green-600' : 'stroke-foreground')} />
        )}
        {tip && hover && !drag && !same(tip, hover) && (
          <line x1={tip.x} y1={tip.y} x2={hover.x} y2={hover.y} className={cn('[stroke-dasharray:0.25_0.2] [stroke-width:0.07]', ink)} />
        )}
        {/* Handles on the corners' points, where a press takes them: none on words or strokes. */}
        {(tool === 'points' || tool === 'text' || tool === 'select') && cornered(shown).flatMap((shape) => shape.points).map((point, index) => (
          <circle key={index} cx={point.x} cy={point.y} r={0.16} className={cn('fill-background [stroke-width:0.06]', ink)} />
        ))}
        {closable && <circle cx={closable.x} cy={closable.y} r={0.32} className={cn('[stroke-width:0.05]', onKey ? 'fill-green-600/15 stroke-green-600' : 'fill-primary/15 stroke-primary')} />}
        {hover && readable && (tool === 'points' || tool === 'text' || (tool === 'select' && pointHere(hover))) && <circle cx={hover.x} cy={hover.y} r={0.2} className={cn('pointer-events-none', onKey ? 'fill-green-600/40' : 'fill-primary/40')} />}
    </svg>
  );

  if (paper) {
    // On the paper: the drawing where the printed figure stands, its tools floating above it, outside the zoomed sheet.
    return (
      // Not text to edit: inside najm-editor that also leaves the drawing its own presses and keys, Delete first of all.
      <div ref={frame} dir="ltr" contentEditable={false} className={paper.square === 10 ? 'figure cm relative' : 'figure relative'}>
        {surface}
        {textField}
        {typeof document !== 'undefined' && createPortal(
          <FloatingBar frame={frame}>
            <div className="grid gap-1">
              {toolbarRow}
                {!readable && (
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-destructive">
                    <p>{t('examPaper.question.figureTextBroken', { lines: [...read.errors, ...read.keyErrors.map((line) => `${t('examPaper.question.figureLayerKey')} ${line}`)].join(', ') })}</p>
                    <button type="button" onClick={dropBroken} className="rounded-md border border-destructive/40 px-2 py-1 hover:bg-destructive/10">
                      {t('examPaper.question.figureDropBroken')}
                    </button>
                  </div>
                )}
                {full && <p role="status" className="text-xs font-medium text-destructive">{t('examPaper.question.figureTooLong')}</p>}
            </div>
          </FloatingBar>,
          document.body,
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-1">
      {toolbarRow}
      {!readable && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-destructive">
          <p>{t('examPaper.question.figureTextBroken', { lines: [...read.errors, ...read.keyErrors.map((line) => `${t('examPaper.question.figureLayerKey')} ${line}`)].join(', ') })}</p>
          <button type="button" onClick={dropBroken} className="rounded-md border border-destructive/40 px-2 py-1 hover:bg-destructive/10">
            {t('examPaper.question.figureDropBroken')}
          </button>
        </div>
      )}
      {full && <p role="status" className="text-xs font-medium text-destructive">{t('examPaper.question.figureTooLong')}</p>}
      <div ref={frame} dir="ltr" className={cn('relative overflow-x-auto rounded-md border bg-white p-2 dark:bg-background', onKey && 'border-green-600/50')}>
        {surface}
        {textField}
      </div>
    </div>
  );
}
