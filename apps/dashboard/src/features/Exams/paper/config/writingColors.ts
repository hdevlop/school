import type { WritingHighlight } from '@sms/contracts';

/** The colours the bar offers for words, as Word's standard ones: none is the paper's black. */
export const WRITING_TEXT_COLORS = ['c00000', 'ff0000', 'ffc000', '00b050', '0070c0', '002060', '7030a0', '7f7f7f'] as const;

/** The highlights the bar offers, Word's first ones. */
export const WRITING_HIGHLIGHTS = ['yellow', 'green', 'cyan', 'magenta', 'lightGray'] as const satisfies readonly WritingHighlight[];

/** Each of Word's highlight colours, as Word draws it. */
export const HIGHLIGHT_CSS: Readonly<Record<WritingHighlight, string>> = {
  yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', lightGray: '#c0c0c0',
  red: '#ff0000', blue: '#0000ff', darkYellow: '#808000', darkGreen: '#008000', darkCyan: '#008080',
  darkMagenta: '#800080', darkRed: '#800000', darkBlue: '#000080', darkGray: '#808080', black: '#000000',
};

/** A Word colour (`w:color`) the paper keeps: six digits, never Word's « auto » nor plain black. */
export function writingColorOf(value: string | undefined): string | undefined {
  const color = value?.toLowerCase();
  return color && /^[0-9a-f]{6}$/.test(color) && color !== '000000' ? color : undefined;
}

/** The colour names editors write in HTML. */
const CSS_NAMES: Readonly<Record<string, string>> = {
  red: 'ff0000', maroon: '800000', orange: 'ffa500', yellow: 'ffff00', olive: '808000', lime: '00ff00', green: '008000', aqua: '00ffff', cyan: '00ffff',
  teal: '008080', blue: '0000ff', navy: '000080', fuchsia: 'ff00ff', magenta: 'ff00ff', purple: '800080', silver: 'c0c0c0', lightgrey: 'c0c0c0', lightgray: 'c0c0c0',
  gray: '808080', grey: '808080', white: 'ffffff', black: '000000', windowtext: '000000',
};

/** A colour as a browser gives it back (« rgb(192, 0, 0) », « red »), as six digits. */
function cssHex(value: string): string | undefined {
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/u.exec(value);
  if (!rgb) return CSS_NAMES[value.toLowerCase()];
  return rgb[4] === '0' ? undefined : rgb.slice(1, 4).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('');
}

/** The colour a Word drawing's line is given (« red », « #c00000 »), as six digits. */
export const cssColor = (value: string): string | undefined => (/^#[0-9a-f]{6}$/iu.test(value) ? value.slice(1).toLowerCase() : CSS_NAMES[value.toLowerCase()]);

/** The colour of pasted words: `null` for what is black or nearly, the paper's own; undefined for one it cannot take, or too pale to read on its white. */
export function pastedColor(value: string): string | null | undefined {
  const hex = cssHex(value);
  if (!hex) return undefined;
  const [red, green, blue] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  if (Math.max(red, green, blue) <= 64) return null;
  return red * 0.299 + green * 0.587 + blue * 0.114 > 215 ? undefined : hex;
}

/** The highlight of pasted words, one of Word's; `null` for none, undefined for any other background. */
export function pastedHighlight(value: string): WritingHighlight | null | undefined {
  if (/^(transparent|initial|inherit|unset|none|white|rgb\(255, 255, 255\)|rgba\(.*, 0\))$/iu.test(value)) return null;
  const hex = cssHex(value);
  return (Object.keys(HIGHLIGHT_CSS) as WritingHighlight[]).find((name) => HIGHLIGHT_CSS[name] === `#${hex}`);
}

/** One indent step, Word's: 1.27 cm. */
export const INDENT_MM = 12.7;
