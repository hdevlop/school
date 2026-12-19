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

/** One indent step, Word's: 1.27 cm. */
export const INDENT_MM = 12.7;
