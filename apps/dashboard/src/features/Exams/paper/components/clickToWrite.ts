import type { MouseEvent } from 'react';
import { placeWritingRange, readWritingRange } from './writingSelection';

/** What a click acts on by itself: the paper's content, a field, a control. */
const CONTENT = '[data-block], [data-writing], [contenteditable], button, input, textarea, select, a, [tabindex], [role=button]';
/** Where writing can go on a sheet: an empty place between blocks, the first line of a blank paper, a text. */
const PLACES = '.free-gap, .free-start, .free-writing';

/**
 * A click on a sheet's empty space writes there, as in Word: between two
 * questions, beside them, or under everything. The caret goes to the writing
 * place nearest the click, above or below it. In a text, it goes to the line
 * clicked beside, else to the text's start or end; an empty place opens to
 * type in. A click on the paper's content (a question, the header, a picture)
 * keeps doing what it does.
 */
export function writeWhereClicked(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  const sheet = event.currentTarget;
  const target = event.target as Element;
  // A figure's or a table's tools float over the sheet from outside it (a portal): React brings their presses here too.
  if (!sheet.contains(target)) return;
  // Only what is on the sheet: the editor around it can be focusable too.
  const hit = target.closest(CONTENT);
  if (hit && sheet.contains(hit)) return;
  const y = event.clientY;
  let nearest: { place: HTMLElement; box: DOMRect; distance: number } | undefined;
  for (const place of sheet.querySelectorAll<HTMLElement>(PLACES)) {
    if (!place.querySelector('[data-writing]')) continue;
    const box = place.getBoundingClientRect();
    const distance = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0;
    // On a tie (a click exactly between two), the lower place: what follows the click.
    if (!nearest || distance <= nearest.distance) nearest = { place, box, distance };
  }
  if (!nearest) return;
  const field = nearest.place.querySelector<HTMLElement>('[data-writing]')!;
  event.preventDefault();
  field.focus({ preventScroll: true });
  if (!nearest.place.classList.contains('free-writing')) return;
  const { box } = nearest;
  const end = document.createRange();
  end.selectNodeContents(field);
  const at = y < box.top ? { start: 0, end: 0 }
    : y > box.bottom ? readWritingRange(field, collapsed(end, false))
      : readWritingRange(field, pointRange(Math.min(Math.max(event.clientX, box.left + 1), box.right - 1), y) ?? collapsed(end, false));
  if (at) placeWritingRange(field, { start: at.start, end: at.start });
}

/** What a click opens, on the sheets: a question, a title, the reading text, the header. */
const OPENED = '[data-question], h4[data-block], [data-reading-text], .pick-header';

/**
 * On a touch screen, the writing's tools close when the caret leaves it, and
 * the sheets move up. Left to happen at the press, that takes what was touched
 * from under the finger and its click lands on something else: the caret leaves
 * once the click is there.
 */
export function keepWritingUntilClick(event: MouseEvent<HTMLElement>) {
  const writing = document.activeElement;
  if (event.button !== 0 || !(writing instanceof HTMLElement) || !writing.matches('[data-writing]') || !window.matchMedia('(pointer: coarse)').matches) return;
  const target = event.target as Element;
  if (!target.closest(OPENED) || target.closest('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  event.currentTarget.addEventListener('click', () => { if (document.activeElement === writing) writing.blur(); }, { once: true, capture: true });
}

function collapsed(range: Range, toStart: boolean) {
  range.collapse(toStart);
  return range;
}

/** The caret at a point of the screen, in Chrome, Safari and Firefox. */
export function pointRange(x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y);
  if (position) {
    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    return range;
  }
  return document.caretRangeFromPoint?.(x, y) ?? undefined;
}
