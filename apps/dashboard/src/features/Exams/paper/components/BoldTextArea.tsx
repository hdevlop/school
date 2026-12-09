'use client';

import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Bold, Underline } from 'lucide-react';
import { cn } from 'najm-kit';
import { usePartTranslation } from './partLanguage';
import { styledPieces, type ExamPaperBold } from '@sms/contracts';
import { isBoldAt, toggleBold } from '../config/paperBold';
import { AreaField } from './paperFields';

/** What the layer behind the field copies from it, so its words wrap on the same lines. */
const MIRRORED = [
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'textIndent', 'textAlign', 'tabSize', 'direction', 'unicodeBidi', 'whiteSpace', 'overflowWrap', 'wordBreak',
] as const;

type Props = {
  id: string;
  value: string;
  bold: readonly ExamPaperBold[] | undefined;
  onValue: (value: string) => void;
  onBold: (bold: ExamPaperBold[]) => void;
  underline: readonly ExamPaperBold[] | undefined;
  onUnderline: (underline: ExamPaperBold[]) => void;
  className?: string;
};

type Style = 'bold' | 'underline';

/**
 * The reading text's field, with words marked bold or underlined. A textarea
 * cannot show bold (bold letters are wider and would drift from the caret),
 * so the bold words are highlighted on a copy of the text laid behind it, and
 * print bold on the paper; the underlined ones are underlined on the copy.
 * The field grows with its text: the copy never scrolls apart from it. Both
 * cover whole words: the selection, or the word the caret is in, toggles with
 * the buttons or Ctrl/Cmd+B and Ctrl/Cmd+U.
 */
export function BoldTextArea({ id, value, bold, onValue, onBold, underline, onUnderline, className }: Props) {
  const { t } = usePartTranslation();
  const area = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Record<Style, boolean>>({ bold: false, underline: false });
  const runsOf = (style: Style) => (style === 'bold' ? bold : underline);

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

  const readSelection = () => {
    const node = area.current;
    if (node) {
      setActive({
        bold: isBoldAt(value, bold, node.selectionStart, node.selectionEnd),
        underline: isBoldAt(value, underline, node.selectionStart, node.selectionEnd),
      });
    }
  };

  const toggle = (style: Style) => {
    const node = area.current;
    if (!node) return;
    const result = toggleBold(value, runsOf(style), node.selectionStart, node.selectionEnd);
    if (!result) return;
    (style === 'bold' ? onBold : onUnderline)(result.runs);
    node.focus();
    // The words it covered stay selected, so the teacher sees what changed.
    node.setSelectionRange(result.range.start, result.range.end);
    setActive((current) => ({ ...current, [style]: isBoldAt(value, result.runs, result.range.start, result.range.end) }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'b' && key !== 'u') return;
    // Firefox opens its bookmarks on Ctrl+B, and every browser the page's source on Ctrl+U.
    event.preventDefault();
    toggle(key === 'b' ? 'bold' : 'underline');
  };

  const count = bold?.length ?? 0;
  const buttons = [
    { style: 'bold' as const, Icon: Bold, label: t('examPaper.text.bold'), title: t('examPaper.text.boldShortcut') },
    { style: 'underline' as const, Icon: Underline, label: t('examPaper.text.underline'), title: t('examPaper.text.underlineShortcut') },
  ];

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {buttons.map(({ style, Icon, label, title }) => (
          <button
            key={style}
            type="button"
            aria-pressed={active[style]}
            aria-controls={id}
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
            {label}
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
          {styledPieces(value, { bold, underline }).map((piece, index) => {
            // The copy's letters are transparent: its underline takes the text's colour of its own.
            const underlined = piece.underline ? 'underline decoration-foreground decoration-[1.5px] underline-offset-[3px]' : undefined;
            return piece.bold
              ? <mark key={index} className={cn('rounded-sm bg-amber-200/80 text-transparent dark:bg-amber-400/35', underlined)}>{piece.text}</mark>
              : <span key={index} className={underlined}>{piece.text}</span>;
          })}
        </div>
        <AreaField
          ref={area}
          id={id}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          onKeyDown={onKeyDown}
          onSelect={readSelection}
          className={cn('relative resize-none overflow-hidden bg-transparent dark:bg-transparent', className)}
        />
      </div>
    </div>
  );
}
