/**
 * Small empty shapes Word draws over a line: a circle between two words to
 * write their shared syllable in, a box to tick. Word keeps them apart from
 * the words, at a distance from the page's edge, usually on the blank line
 * above. The paper has them as a character among the words, so the space they
 * stand over is found again by measuring the line. A font's widths are not
 * known here: they are estimated, which tells one gap from the next.
 */

/** What an empty round or square shape becomes among the words. */
export const DRAWN_MARKS = { round: '◯', square: '□' } as const;
export type DrawnMarkKind = keyof typeof DRAWN_MARKS;
/** The shapes a character stands for, in millimetres: a larger one is a figure or a frame, a longer one no circle or box. */
export const DRAWN_MARK_MM = { min: 3, max: 20, ratio: 2 } as const;
/** The largest a mark is written, in points: over this it would push its line apart from the others. */
export const DRAWN_MARK_PT = 24;

/** Word's usual tab stops, in points. */
const TAB_PT = 35.4;
/** The farthest a mark may stand from the space it is given, in points: farther, nothing says it goes there. */
const REACH_PT = 45;
/** How much farther a space between two plain words counts for a number. */
const BESIDE_PT = 20;
const BLANK = /^(?:[._]{3}|.{0,2}…)/u;
/** A gap this wide beside a mark's own width can hold it: a single space between two words is no place for one. */
const ROOM = 0.6;

const ARABIC_MARK = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/u;
const charWidth = (character: string) => (/[\s.,:;'’!|،؛ilj]/u.test(character) ? 0.27 : ARABIC_MARK.test(character) ? 0
  : /[\u0600-\u06ff]/u.test(character) ? 0.38 : character === '…' ? 1 : /\p{Lu}/u.test(character) ? 0.68 : 0.5);

/** About how wide words are on one line, in points. */
export const lineWidth = (pieces: readonly { text: string; pt: number }[]) =>
  pieces.reduce((sum, { text, pt }) => sum + [...text].reduce((width, character) => width + (character === '\t' ? TAB_PT : charWidth(character) * pt), 0), 0);

/** A line's words with their size in points; `tabs`: its own stops, `lead`: where its words begin, both from its first edge. */
export type MeasuredLine = { pieces: readonly { text: string; pt: number }[]; tabs: readonly number[]; lead: (width: number) => number };
/** A mark's middle from the line's first edge (the right one in Arabic), and its width, in points. `tight`: a number, written wherever the line has a space. */
export type MarkPlace = { at: number; width: number; tight?: true };
/** Where a mark goes: in place of the characters from `start` to `end`, with that many spaces on each side. */
export type MarkSpot = { start: number; end: number; before: number; after: number };

/**
 * The spaces of a line its marks stand over, in reading order; null when one
 * of them has none near.
 */
export function markSpots(line: MeasuredLine, marks: readonly MarkPlace[]): MarkSpot[] | null {
  const text = line.pieces.map((piece) => piece.text).join('');
  const sizes = line.pieces.flatMap((piece) => [...piece.text].flatMap((character) => Array<number>(character.length).fill(piece.pt)));
  if (!text.trim() || /[\n\r]/u.test(text)) return null;
  // Where each character begins, from the first one.
  const measure = (from: number) => {
    const places = [from];
    for (let index = 0; index < text.length; index++) {
      const now = places[index];
      if (text[index] === '\t') places.push(line.tabs.find((stop) => stop > now + 0.5) ?? (Math.floor(now / TAB_PT + 0.01) + 1) * TAB_PT);
      else places.push(now + charWidth(text[index]) * sizes[index]);
    }
    return places;
  };
  const lead = line.lead(measure(0)[text.length]);
  const places = measure(lead);
  const first = text.length - text.trimStart().length;
  const last = text.trimEnd().length;
  type Slot = { start: number; end: number; from: number; to: number; edge?: true };
  const slots: Slot[] = [{ start: 0, end: first, from: -Infinity, to: places[first], edge: true }];
  for (const gap of text.slice(first, last).matchAll(/\s+/gu)) {
    const start = first + gap.index;
    const end = start + gap[0].length;
    slots.push({ start, end, from: places[start], to: places[end] });
  }
  slots.push({ start: last, end: text.length, from: places[last], to: Infinity, edge: true });

  const cost = ({ at, width, tight }: MarkPlace, slot: Slot) => {
    if (!tight && !slot.edge && slot.to - slot.from < width * ROOM) return Infinity;
    const away = slot.edge ? Math.max(0, slot.from - at, at - slot.to) : Math.abs(at - (slot.from + slot.to) / 2);
    if (away > REACH_PT) return Infinity;
    // A number names a blank: a space beside dots before one between two words.
    const blank = BLANK.test(text.slice(Math.max(0, slot.start - 3), slot.start)) || BLANK.test(text.slice(slot.end, slot.end + 3));
    return tight && !blank ? away + BESIDE_PT : away;
  };
  // Each mark in a space of its own, in their order, the least far in all; the line's ends take one each too.
  let best: { cost: number; slots: number[] }[] = slots.map(() => ({ cost: 0, slots: [] }));
  for (const mark of marks) {
    const next: typeof best = [];
    for (let index = 0; index < slots.length; index++) {
      const own = cost(mark, slots[index]);
      const before = mark === marks[0] ? { cost: 0, slots: [] as number[] } : best[index - 1];
      const taken = before ? { cost: before.cost + own, slots: [...before.slots, index] } : { cost: Infinity, slots: [] };
      next.push(index && next[index - 1].cost <= taken.cost ? next[index - 1] : taken);
    }
    best = next;
  }
  const found = best[slots.length - 1];
  if (!Number.isFinite(found.cost)) return null;
  return found.slots.map((index, order): MarkSpot => {
    const { start, end, from, to, edge } = slots[index];
    if (marks[order].tight) return { start, end, before: index ? 1 : 0, after: index < slots.length - 1 ? 1 : 0 };
    if (edge) return start === 0 && end === first && index === 0 ? { start, end, before: 0, after: 3 } : { start, end, before: 3, after: 0 };
    // The words stay about where they were: the space left on each side is what the mark does not fill.
    const space = charWidth(' ') * (sizes[start] || 12);
    const side = Math.min(12, Math.max(2, Math.round((to - from - marks[order].width) / 2 / space)));
    return { start, end, before: side, after: side };
  });
}

/** A number in a small shape (a star, a circle) floating by the words it numbers: « ① », up to 20. One too narrow for what was typed in it shows its first. */
export function circledNumber(words: string): string | null {
  const said = /^(\d{1,2})(?:[.…]+\1)?$/u.exec(words.trim());
  const value = Number(said?.[1]);
  return value >= 1 && value <= 20 ? String.fromCodePoint(0x245f + value) : null;
}
