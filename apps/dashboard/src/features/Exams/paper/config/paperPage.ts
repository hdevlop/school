import {
  EXAM_PAPER_PAGE, FREE_IMAGE_MM,
  type ExamPaperHeader, type ExamPaperMargins, type ExamPaperOrientation, type ExamPaperPage, type ExamPaperPageFrame, type ExamPaperPageNumber, type FreeImageBlock,
} from '@sms/contracts';

/**
 * The paper's sheet: A4 upright or on its side, its margins, and the lines
 * that run at the top and foot of its pages. Everything that draws, prints or
 * writes the paper takes its sizes from here, so a paper that sets none of
 * them is laid out exactly as it was before they could be set.
 */

const { width: A4_WIDTH, height: A4_HEIGHT, margins: USUAL, marginMin, marginMax } = EXAM_PAPER_PAGE;
export const PX_MM = 96 / 25.4;
/** From the sheet's edge to its running lines, and from them to the writing, in millimetres: past the paper's frame. */
export const RUNNING_MM = { top: 7, bottom: 7, gap: 2 } as const;
/** A page number alone, with no footer beside it: from the sheet's edge, and its line, as every paper had it before its page could be set. */
export const NUMBER_MM = { bottom: 6, line: 3 } as const;
/** What a page keeps free of a picture as tall as it may be: its instruction's room. */
const PICTURE_ROOM_MM = A4_HEIGHT - USUAL.top - USUAL.bottom - FREE_IMAGE_MM.height;

type PageHeader = Pick<ExamPaperHeader, 'page'>;
export type PageFrame = ExamPaperPageFrame | 'usual';

export type PageSetup = {
  orientation: ExamPaperOrientation;
  /** The sheet, in millimetres. */
  width: number;
  height: number;
  margins: ExamPaperMargins;
  /** The writing's width, and the tallest a picture prints. */
  textWidth: number;
  pictureHeight: number;
  header: string;
  footer: string;
  /** `auto`: « 1 / 3 » on a paper of several pages only. */
  numbers: ExamPaperPageNumber | 'auto';
  /** `usual`: the double line. */
  frame: PageFrame;
};

/** The paper's page as it prints: what it sets, else the usual. */
export function pageSetup({ page }: PageHeader): PageSetup {
  const orientation = page?.orientation ?? 'portrait';
  const turned = orientation === 'landscape';
  const width = turned ? A4_HEIGHT : A4_WIDTH;
  const height = turned ? A4_WIDTH : A4_HEIGHT;
  const margins = page?.margins ?? USUAL;
  return {
    orientation, width, height, margins,
    textWidth: width - margins.left - margins.right,
    pictureHeight: Math.min(FREE_IMAGE_MM.height, height - margins.top - margins.bottom - PICTURE_ROOM_MM),
    header: page?.header?.trim() ?? '',
    footer: page?.footer?.trim() ?? '',
    numbers: page?.numbers ?? 'auto',
    frame: page?.frame ?? 'usual',
  };
}

/** The sheet's width on screen at 100 %, in CSS pixels. */
export const sheetWidthPx = (header: PageHeader) => Math.round(pageSetup(header).width * PX_MM);

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
/**
 * The sheet's sizes as PAPER_CSS reads them, `top` and `bottom` where the
 * writing starts and ends on it (pageRoom); none for a paper that sets no
 * page: PAPER_CSS has the usual ones.
 */
export function sheetStyle(header: PageHeader, top: number, bottom: number) {
  if (!header.page) return undefined;
  const { width, height, margins, textWidth, pictureHeight } = pageSetup(header);
  return {
    '--page-w': `${width}mm`, '--page-h': `${height}mm`, '--page-top': `${top}mm`, '--page-bottom': `${bottom}mm`,
    '--page-left': `${margins.left}mm`, '--page-right': `${margins.right}mm`, '--text-w': `${textWidth}mm`, '--picture-h': `${pictureHeight}mm`,
  };
}

export const sameMargins = (a: ExamPaperMargins, b: ExamPaperMargins) => SIDES.every((side) => Math.abs(a[side] - b[side]) < 0.05);
/** A margin the paper may have, to the tenth of a millimetre. */
export const clampMargin = (mm: number) => Math.round(Math.min(marginMax, Math.max(marginMin, mm)) * 10) / 10;

/**
 * The page with a change made to it, as the paper keeps it: what is the usual
 * is not kept, and nothing at all when all of it is.
 */
export function changePage(page: ExamPaperPage | undefined, change: Partial<ExamPaperPage>): ExamPaperPage | undefined {
  const next = { ...page, ...change };
  const line = (text: string | undefined) => text?.replace(/[\r\n\u0000\u2028\u2029]+/gu, ' ').slice(0, EXAM_PAPER_PAGE.running);
  const kept: ExamPaperPage = {
    ...(next.orientation === 'landscape' ? { orientation: next.orientation } : {}),
    ...(next.margins && !sameMargins(next.margins, USUAL) ? { margins: next.margins } : {}),
    ...(line(next.header) ? { header: line(next.header) } : {}),
    ...(line(next.footer) ? { footer: line(next.footer) } : {}),
    ...(next.numbers ? { numbers: next.numbers } : {}),
    ...(next.frame ? { frame: next.frame } : {}),
  };
  return Object.keys(kept).length ? kept : undefined;
}

/** Margins offered by name, as a word processor's: the paper's own, then wider ones. */
export const MARGIN_PRESETS = {
  usual: { ...USUAL },
  medium: { top: 15, right: 15, bottom: 15, left: 15 },
  wide: { top: 25, right: 25, bottom: 25, left: 25 },
} as const satisfies Record<string, ExamPaperMargins>;
export type MarginPreset = keyof typeof MARGIN_PRESETS;
export const marginPreset = (margins: ExamPaperMargins) =>
  (Object.keys(MARGIN_PRESETS) as MarginPreset[]).find((name) => sameMargins(MARGIN_PRESETS[name], margins)) ?? null;

/** Whether the pages are numbered, on a paper of `count` pages. */
export const numbersShown = ({ numbers }: Pick<PageSetup, 'numbers'>, count: number) => (numbers === 'auto' ? count > 1 : numbers !== 'none');
export const pageNumberText = ({ numbers }: Pick<PageSetup, 'numbers'>, index: number, count: number) =>
  (numbers === 'number' ? String(index + 1) : `${index + 1} / ${count}`);

/**
 * Where the writing starts and ends on the pages, in millimetres from the
 * sheet's edges, its running lines as tall as drawn (`head`, `foot`: 0 for
 * none): the margins, or further in where a running line needs the room, as
 * Word moves its text. The first page has the school's header, never the
 * running one.
 */
export function pageRoom(setup: PageSetup, head: number, foot: number) {
  const { margins, height, numbers } = setup;
  const below = setup.footer ? RUNNING_MM.bottom + foot : numbers === 'none' ? 0 : NUMBER_MM.bottom + NUMBER_MM.line;
  const bottom = below ? Math.max(margins.bottom, below + RUNNING_MM.gap) : margins.bottom;
  const top = setup.header ? Math.max(margins.top, RUNNING_MM.top + head + RUNNING_MM.gap) : margins.top;
  return {
    firstTop: margins.top, top, bottom,
    /** The writing's height on the first page and on the others, in CSS pixels. */
    firstBody: (height - margins.top - bottom) * PX_MM,
    body: (height - top - bottom) * PX_MM,
  };
}

/**
 * A picture of the writing as wide as this page lets it print: its own width,
 * less where it would be taller than the page holds (a page on its side). The
 * width it was given is kept in the paper, for when the page is turned back.
 */
export function printedImage<T extends Pick<FreeImageBlock, 'width' | 'ratio'>>(image: T, setup: PageSetup): T {
  // The usual page is the one a picture's width was checked against.
  if (setup.pictureHeight === FREE_IMAGE_MM.height && setup.textWidth === FREE_IMAGE_MM.width) return image;
  const width = widestImage(image.ratio, setup);
  return image.width > width ? { ...image, width } : image;
}

/** The widest a picture of this shape prints on this page, in per cent of the writing's width, to the hundredth. */
export const widestImage = (ratio: number, { pictureHeight, textWidth }: PageSetup) =>
  Math.max(1, Math.floor((pictureHeight * ratio * 10_000) / textWidth) / 100);
