'use client';

import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Bold, Italic, Underline } from 'lucide-react';
import { cn } from 'najm-kit';
import { usePartTranslation } from './partLanguage';
import { styledPieces, type ExamPaperBold, type ExamPaperStyles, type ExamPaperTextStyle, type StyledPiece } from '@sms/contracts';
import { isBoldAt, toggleBold } from '../config/paperBold';
import { shortcutKey } from '../config/shortcutKey';
import { AreaField } from './paperFields';
import { refreshStyleTarget, useFieldStyleTarget } from './styleTarget';

/** What the layer behind the field copies from it, so its words wrap on the same lines. */
const MIRRORED = [
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'textIndent', 'textAlign', 'tabSize', 'direction', 'unicodeBidi', 'whiteSpace', 'overflowWrap', 'wordBreak',
] as const;

/**
 * How the copy laid behind a field shows a styled word, its letters keeping
 * their widths so the caret stays on them: bold highlighted amber, italic
 * blue, both half of each, underlined underlined. Nothing for a plain word.
 */
export function mirrorStyle(piece: Pick<StyledPiece, ExamPaperTextStyle>) {
  if (!piece.bold && !piece.italic && !piece.underline) return undefined;
  return cn(
    piece.bold && piece.italic
      ? 'rounded-sm bg-linear-to-b from-amber-200/80 from-50% to-sky-200/80 to-50% dark:from-amber-400/35 dark:to-sky-400/35'
      : piece.bold ? 'rounded-sm bg-amber-200/80 dark:bg-amber-400/35'
        : piece.italic && 'rounded-sm bg-sky-200/80 dark:bg-sky-400/35',
    piece.underline && 'underline decoration-foreground decoration-[1.5px] underline-offset-[3px]',
  );
}

/** The styles' buttons, their keys and icons, in a word processor's order. */
export const STYLE_KEYS: Record<string, ExamPaperTextStyle> = { b: 'bold', i: 'italic', u: 'underline' };
export const STYLE_ICONS = { bold: Bold, italic: Italic, underline: Underline } as const;

type Props = {
  id: string;
  value: string;
  styles: ExamPaperStyles;
  onValue: (value: string) => void;
  onStyle: (style: ExamPaperTextStyle, runs: ExamPaperBold[]) => void;
  className?: string;
};

/**
 * The reading text's field, with words marked bold, italic or underlined. A
 * textarea cannot show them (bold and slanted letters are wider and would
 * drift from the caret), so they are marked on a copy of the text laid behind
 * it (mirrorStyle), and print as they are on the paper. The field grows with
 * its text: the copy never scrolls apart from it. Each covers whole words:
 * the selection, or the word the caret is in, toggles with the buttons,
 * Ctrl/Cmd+B, I and U, or the paper's bar while the field has the focus.
 */
export function BoldTextArea({ id, value, styles, onValue, onStyle, className }: Props) {
  const { t } = usePartTranslation();
  const area = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Record<ExamPaperTextStyle, boolean>>({ bold: false, italic: false, underline: false });

  const fit = useCallback(() => {
    const node = area.current;
    const copy = mirror.current;
    if (!node || !copy) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
    const style = getComputedStyle(node);
    for (const key of MIRRORED) copy.style[key] = style[key];
  }, []);

  useLayoutEffect(fit, [fit, value]);
  useLayoutEffect(() => {
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);

  const stylesAt = (start: number, end: number) => ({
    bold: isBoldAt(value, styles.bold, start, end),
    italic: isBoldAt(value, styles.italic, start, end),
    underline: isBoldAt(value, styles.underline, start, end),
  });

  const readSelection = () => {
    const node = area.current;
    if (node) setActive(stylesAt(node.selectionStart, node.selectionEnd));
    refreshStyleTarget();
  };

  const toggle = (style: ExamPaperTextStyle) => {
    const node = area.current;
    if (!node) return;
    const result = toggleBold(value, styles[style], node.selectionStart, node.selectionEnd);
    if (!result) return;
    onStyle(style, result.runs);
    node.focus();
    // The words it covered stay selected, so the teacher sees what changed.
    node.setSelectionRange(result.range.start, result.range.end);
    setActive((current) => ({ ...current, [style]: isBoldAt(value, result.runs, result.range.start, result.range.end) }));
  };

  const target = useFieldStyleTarget({
    active: () => {
      const node = area.current;
      return node ? stylesAt(node.selectionStart, node.selectionEnd) : { bold: false, italic: false, underline: false };
    },
    toggle,
  });

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const style = STYLE_KEYS[shortcutKey(event)];
    if (!style) return;
    // Firefox opens its bookmarks on Ctrl+B, and every browser the page's source on Ctrl+U.
    event.preventDefault();
    toggle(style);
  };

  const count = styles.bold?.length ?? 0;
  const buttons = (['bold', 'italic', 'underline'] as const).map((style) => ({
    style, Icon: STYLE_ICONS[style], label: t(`examPaper.text.${style}`), title: t(`examPaper.text.${style}Shortcut`),
  }));

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {buttons.map(({ style, Icon, label, title }) => (
          <button
            key={style}
            type="button"
            aria-pressed={active[style]}
            aria-controls={id}
            aria-label={label}
            title={title}
            // Keeps the field's focus and selection.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle(style)}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors',
              active[style] ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-background hover:bg-muted',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            <span className={style === 'bold' ? undefined : 'max-sm:hidden'}>{label}</span>
          </button>
        ))}
        <span className="text-xs text-muted-foreground">{t('examPaper.text.boldHint')}</span>
        {count > 0 && <span className="ms-auto text-xs tabular-nums text-muted-foreground">{t('examPaper.text.boldRuns', { count })}</span>}
      </div>
      <div className="relative rounded-md bg-background">
        <div
          ref={mirror}
          aria-hidden
          className="pointer-events-none absolute inset-0 select-none overflow-hidden border-solid border-transparent text-transparent"
        >
          {styledPieces(value, styles).map((piece, index) => {
            const look = mirrorStyle(piece);
            // The copy's letters are transparent: its underline takes the text's colour of its own.
            return look ? <mark key={index} className={cn('bg-transparent text-transparent', look)}>{piece.text}</mark> : <span key={index}>{piece.text}</span>;
          })}
        </div>
        <AreaField
          ref={area}
          id={id}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          onKeyDown={onKeyDown}
          onSelect={readSelection}
          onFocus={target.onFocus}
          onBlur={target.onBlur}
          className={cn('relative resize-none overflow-hidden bg-transparent dark:bg-transparent', className)}
        />
      </div>
    </div>
  );
}
