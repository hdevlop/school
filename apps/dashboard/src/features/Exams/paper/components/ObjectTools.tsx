'use client';

import { useState, type ReactNode } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowRight, Columns3, Crop, FoldVertical, Grid2x2, ImagePlus, Link2, Minus, MoveDown, MoveUp, PaintBucket, PanelTop, Plus, Rows3, Square, SquareDashed,
  SquareDashedMousePointer, TableCellsMerge, TableCellsSplit, TextWrap, Trash2, UnfoldHorizontal, UnfoldVertical, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { cn, toast } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, FREE_LINES, FREE_LINES_RULING_VALUES, FREE_CELL_PICTURE, FREE_TABLE_SIZE, type ExamPaper, type FreeTableBlock } from '@sms/contracts';
import { imageMaxWidth, imageMinWidth, shownImage } from '../config/freeImage';
import { pageSetup, widestImage } from '../config/paperPage';
import { moveFreeLines } from '../config/freeLines';
import { cellPictures, cellPictureWidth, cellRoom, headerAllowed, mergeAt, mergeCells, resizeColumn, resizeRow, selectedRect, setBorders, shadeCells, splitCell, withCellPictures, type TableCell } from '../config/freeTable';
import { writingAt } from '../config/paperFreeText';
import { moveFreeBlock } from '../config/paperMove';
import { BLOCK } from '../config/paperPages';
import { CropPictureDialog } from './CropPictureDialog';
import type { PaperEdit } from './PaperEditing';
import { NumberField } from './paperFields';
import { MenuTool, Separator, swatch, Tool, TOOL } from './paperTools';
import { RibbonGroup, RibbonTool } from './ribbonLayout';

/** A chosen answer area's tools, and on a phone a picture's or a table's: floating just under it, never a bar of their own that moves the page. */
const FLYOUT = 'flex items-center gap-0.5 whitespace-nowrap rounded-lg border bg-card p-1 shadow-lg [&>*]:shrink-0';

/** Cell colours: light, so the words stay easy to read printed. */
const TABLE_SHADES = ['f1f5f9', 'e5e7eb', 'fef3c7', 'fde68a', 'dbeafe', 'dcfce7', 'fee2e2', 'ede9fe'] as const;
const TABLE_BORDERS = [['all', Grid2x2], ['outside', Square], ['rows', Rows3], ['none', SquareDashed]] as const;
const SIDES = [['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const;

/** What can be done to the chosen table, and to its chosen cells; null with none chosen. */
function useTable(paper: ExamPaper, edit: PaperEdit) {
  const { t } = useTranslation();
  const editor = edit.writing?.table;
  const cell = editor?.active;
  const table = paper.freeBlocks?.find((block) => block.id === cell?.id);
  if (!editor || !cell || table?.kind !== 'table' || !table.rows[cell.row] || !table.align[cell.column]) return null;
  const { rows, align } = table;
  const rect = selectedRect(table, cell);
  const several = rect.bottom > rect.top || rect.right > rect.left;
  const single: TableCell = { id: cell.id, row: rect.top, column: rect.left };
  const apply = (next: FreeTableBlock | null, then: TableCell = cell, refused?: string) => {
    if (!next) { if (refused) toast(t(refused)); return; }
    editor.commit(next, cell, true);
    editor.choose(then);
  };
  const grow = (rowsBy: number, columnsBy: number) => {
    const end = cell.to ?? { row: rect.bottom, column: rect.right };
    editor.choose({ ...cell, to: { row: Math.min(rows.length - 1, end.row + rowsBy), column: Math.min(align.length - 1, end.column + columnsBy) } });
  };
  /** The chosen row's height now, in millimetres: its least height when set, else as drawn. A computed height is the one before the paper's zoom. */
  const heightNow = () => {
    const set = table.heights?.[rect.bottom];
    if (set) return set;
    const row = document.querySelector<HTMLElement>(`[data-block="${BLOCK.table(table.id)}"] tr[data-index="${rect.bottom}"]`);
    return row ? (parseFloat(getComputedStyle(row).height) * 25.4) / 96 : 9;
  };
  // The cell's pictures: the chosen one, else its last.
  const pictures = cellPictures(table, rect.bottom === rect.top ? { row: cell.row, column: cell.column } : { row: rect.top, column: rect.left });
  const at = { row: rect.top, column: rect.left };
  const chosen = several && !mergeAt(table, cell.row, cell.column) ? -1 : Math.min(cell.picture ?? pictures.length - 1, pictures.length - 1);
  const picture = pictures[chosen];
  const room = cellRoom(table, at, pageSetup(paper.header).textWidth);
  const change = (patch: Partial<(typeof pictures)[number]>) => () => apply(
    withCellPictures(table, at, pictures.map((item, index) => (index === chosen ? { ...item, ...patch } : item))), { ...single, picture: chosen });
  const width = (table.widths ?? align.map(() => 100 / align.length))[rect.right];
  const height = table.heights?.[rect.bottom];
  return {
    table, cell, single, rect, several, apply,
    act: (action: Parameters<typeof editor.action>[1], at: TableCell = cell) => editor.action(at, action),
    name: several ? t('examPaper.grid.chosen', { rows: rect.bottom - rect.top + 1, columns: rect.right - rect.left + 1 }) : `${t('examPaper.grid.label')} ${rows.length} × ${align.length}`,
    merge: { can: several, run: () => apply(mergeCells(table, rect), single, 'examPaper.grid.mergeRefused') },
    split: { can: Boolean(mergeAt(table, cell.row, cell.column)), run: () => apply(splitCell(table, cell.row, cell.column)) },
    full: { row: rows.length >= EXAM_PAPER_LIMITS.freeTableRows, column: align.length >= EXAM_PAPER_LIMITS.freeTableColumns },
    only: { row: rows.length === 1, column: align.length === 1 },
    growColumn: { can: (cell.to?.column ?? rect.right) < align.length - 1, run: () => grow(0, 1) },
    growRow: { can: (cell.to?.row ?? rect.bottom) < rows.length - 1, run: () => grow(1, 0) },
    oneCell: { can: Boolean(cell.to), run: () => editor.choose(single) },
    width: {
      shown: `${Math.round(width)} %`, set: Boolean(table.widths),
      canLess: align.length > 1 && width > FREE_TABLE_SIZE.column, canMore: align.length > 1,
      less: () => apply(resizeColumn(table, rect.right, -5)), more: () => apply(resizeColumn(table, rect.right, 5)),
      even: () => apply({ ...table, widths: undefined }),
    },
    height: {
      shown: height ? `${height} mm` : t('examPaper.grid.auto'), set: Boolean(height),
      less: () => apply(resizeRow(table, rect.bottom, heightNow() - 2)), more: () => apply(resizeRow(table, rect.bottom, heightNow() + 2)),
      auto: () => apply(resizeRow(table, rect.bottom, null)),
    },
    picture: {
      add: () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp,image/*';
        input.onchange = () => { const file = input.files?.[0]; if (file) void editor.picture(single, file); };
        input.click();
      },
      shown: picture && `${Math.round(Math.min(picture.width, room))} mm`,
      canLess: Boolean(picture) && picture.width > FREE_CELL_PICTURE.min,
      canMore: Boolean(picture) && cellPictureWidth(picture.width + PICTURE_STEP_MM, picture.ratio, room) > Math.min(picture.width, room),
      less: () => change({ width: cellPictureWidth(Math.min(picture.width, room) - PICTURE_STEP_MM, picture.ratio) })(),
      more: () => change({ width: cellPictureWidth(picture.width + PICTURE_STEP_MM, picture.ratio, room) })(),
      below: Boolean(picture?.below),
      side: () => change({ below: picture.below ? undefined : true })(),
      remove: () => apply(withCellPictures(table, at, pictures.filter((_, index) => index !== chosen)), single),
    },
    move: { up: Boolean(moveFreeBlock(paper, table.id, 'up')), down: Boolean(moveFreeBlock(paper, table.id, 'down')) },
    align: align[cell.column],
    shade: table.shading?.find((item) => item.row === rect.top && item.column === rect.left)?.color,
    setShade: (value: string | null) => apply(shadeCells(table, rect, value)),
  };
}
type TableCommands = NonNullable<ReturnType<typeof useTable>>;

function ColumnWidth({ c }: { c: TableCommands }) {
  const { t } = useTranslation();
  return (
    <>
      <Tool keepFocus label={t('examPaper.grid.narrower')} disabled={!c.width.canLess} onClick={c.width.less}><Minus className="size-4" aria-hidden /></Tool>
      <span className="min-w-10 text-center text-xs tabular-nums">{c.width.shown}</span>
      <Tool keepFocus label={t('examPaper.grid.wider')} disabled={!c.width.canMore} onClick={c.width.more}><Plus className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.evenWidths')} disabled={!c.width.set} onClick={c.width.even}><Columns3 className="size-4" aria-hidden /></Tool>
    </>
  );
}

function RowHeight({ c }: { c: TableCommands }) {
  const { t } = useTranslation();
  return (
    <>
      <Tool keepFocus label={t('examPaper.grid.shorter')} disabled={!c.height.set} onClick={c.height.less}><FoldVertical className="size-4" aria-hidden /></Tool>
      <span className="min-w-10 text-center text-xs tabular-nums">{c.height.shown}</span>
      <Tool keepFocus label={t('examPaper.grid.taller')} onClick={c.height.more}><UnfoldVertical className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.autoHeight')} disabled={!c.height.set} onClick={c.height.auto}><X className="size-4" aria-hidden /></Tool>
    </>
  );
}

function Shade({ c, value }: { c: TableCommands; value: (typeof TABLE_SHADES)[number] }) {
  const { t } = useTranslation();
  return (
    <Tool keepFocus label={t(`examPaper.grid.shades.${value}`)} pressed={c.shade === value} onClick={() => c.setShade(value)}>
      <span className="size-5 rounded-sm border border-black/10" style={{ background: `#${value}` }} aria-hidden />
    </Tool>
  );
}

/** How much a cell's picture grows or shrinks at a time, in millimetres. */
const PICTURE_STEP_MM = 5;

/** The chosen cell's picture: its size, over or under the words, taken away. */
function CellPicture({ c }: { c: TableCommands }) {
  const { t } = useTranslation();
  if (!c.picture.shown) return null;
  return (
    <>
      <Tool keepFocus label={t('examPaper.picture.smaller')} disabled={!c.picture.canLess} onClick={c.picture.less}><ZoomOut className="size-4" aria-hidden /></Tool>
      <span className="min-w-10 text-center text-xs tabular-nums">{c.picture.shown}</span>
      <Tool keepFocus label={t('examPaper.picture.larger')} disabled={!c.picture.canMore} onClick={c.picture.more}><ZoomIn className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.pictureBelow')} pressed={c.picture.below} onClick={c.picture.side}><MoveDown className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.picture.remove')} className="text-destructive" onClick={c.picture.remove}><Trash2 className="size-4" aria-hidden /></Tool>
    </>
  );
}

const AXES = [['height', 'row', 'deleteRow', 'row'], ['width', 'column', 'deleteColumn', 'column']] as const;

/** The ribbon's « Création de tableau »: how the chosen table looks. */
export function TableDesignTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const c = useTable(paper, edit);
  if (!c) return null;
  const border = ([value, Icon]: (typeof TABLE_BORDERS)[number]) => (
    <RibbonTool key={value} icon={Icon} label={t(`examPaper.grid.border.${value}`)} pressed={(c.table.borders ?? 'all') === value} onClick={() => c.apply(setBorders(c.table, value))} />
  );
  return (
    <>
      <RibbonGroup label={t('examPaper.grid.shading')} icon={PaintBucket} order={2}
        upper={<>
          {TABLE_SHADES.slice(0, 4).map((value) => <Shade key={value} c={c} value={value} />)}
          <RibbonTool icon={X} label={t('examPaper.grid.shadingNone')} pressed={!c.shade} onClick={() => c.setShade(null)} />
        </>}
        lower={TABLE_SHADES.slice(4).map((value) => <Shade key={value} c={c} value={value} />)} />
      <RibbonGroup label={t('examPaper.grid.borders')} icon={Grid2x2} order={1} upper={TABLE_BORDERS.slice(0, 2).map(border)} lower={TABLE_BORDERS.slice(2).map(border)} />
      <RibbonGroup label={t('examPaper.ribbon.options')}
        upper={<RibbonTool icon={PanelTop} label={t('examPaper.grid.header')} pressed={c.table.header} disabled={!headerAllowed(c.table)} onClick={() => c.act('header')} />} />
    </>
  );
}

/** The ribbon's « Disposition »: the chosen table's rows and columns, its cells joined or cut, their size and place. */
export function TableLayoutTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const c = useTable(paper, edit);
  if (!c) return null;
  const axis = ([name, add, remove, key]: (typeof AXES)[number]) => (
    <>
      <RibbonTool icon={Plus} label={t(`examPaper.grid.${add}`)} text={t(`examPaper.grid.${name}`)} disabled={c.full[key]} onClick={() => c.act(add, c.single)} />
      <RibbonTool icon={Trash2} label={t(`examPaper.grid.${remove}`)} text={null} disabled={c.only[key]} onClick={() => c.act(remove, c.single)} />
    </>
  );
  const named = (name: 'width' | 'height', tools: ReactNode) => <><span className="min-w-14 px-1 text-xs text-muted-foreground">{t(`examPaper.grid.${name}`)}</span>{tools}</>;
  return (
    <>
      <RibbonGroup label={t('examPaper.ribbon.rowsColumns')} upper={axis(AXES[0])} lower={axis(AXES[1])} />
      <RibbonGroup label={t('examPaper.ribbon.merge')}
        upper={<RibbonTool icon={TableCellsMerge} label={t('examPaper.grid.merge')} text={t('examPaper.ribbon.mergeShort')} disabled={!c.merge.can} onClick={c.merge.run} />}
        lower={<RibbonTool icon={TableCellsSplit} label={t('examPaper.grid.split')} text={t('examPaper.ribbon.splitShort')} disabled={!c.split.can} onClick={c.split.run} />} />
      <RibbonGroup label={t('examPaper.ribbon.cells')} icon={SquareDashedMousePointer} order={1}
        upper={<span className="px-1.5 text-xs font-medium text-muted-foreground" aria-live="polite" title={t('examPaper.grid.chooseHint')}>{c.name}</span>}
        lower={<>
          <RibbonTool icon={ArrowRight} flip label={t('examPaper.grid.growColumn')} text={null} disabled={!c.growColumn.can} onClick={c.growColumn.run} />
          <RibbonTool icon={ArrowDown} label={t('examPaper.grid.growRow')} text={null} disabled={!c.growRow.can} onClick={c.growRow.run} />
          <RibbonTool icon={X} label={t('examPaper.grid.chooseOne')} text={null} disabled={!c.oneCell.can} onClick={c.oneCell.run} />
        </>} />
      <RibbonGroup label={t('examPaper.writing.align')}
        upper={SIDES.map(([side, Icon]) => <RibbonTool key={side} icon={Icon} label={t(`examPaper.writing.${side}`)} text={null} pressed={c.align === side} onClick={() => c.act(side)} />)} />
      <RibbonGroup label={t('examPaper.ribbon.size')} icon={UnfoldHorizontal} order={2} upper={named('width', <ColumnWidth c={c} />)} lower={named('height', <RowHeight c={c} />)} />
      <RibbonGroup label={t('examPaper.picture.label')} icon={ImagePlus} order={1}
        upper={<RibbonTool icon={ImagePlus} label={t('examPaper.grid.picture')} text={t('examPaper.grid.pictureShort')} onClick={c.picture.add} />}
        lower={<CellPicture c={c} />} />
      <RibbonGroup label={t('examPaper.writing.move')}
        upper={<RibbonTool icon={MoveUp} label={t('examPaper.picture.up')} hint="Alt ↑" text={null} disabled={!c.move.up} onClick={() => c.act('up')} />}
        lower={<RibbonTool icon={MoveDown} label={t('examPaper.picture.down')} hint="Alt ↓" text={null} disabled={!c.move.down} onClick={() => c.act('down')} />} />
      <RibbonGroup label={t('examPaper.grid.label')}
        upper={<RibbonTool icon={ArrowDown} label={t('examPaper.grid.exit')} hint="Escape" onClick={() => c.act('exit')} />}
        lower={<RibbonTool icon={Trash2} label={t('examPaper.grid.remove')} text={t('examPaper.ribbon.remove')} danger onClick={() => c.act('remove')} />} />
    </>
  );
}

/** A phone's tools for the chosen table, floating under it: choosing cells by steps too, where there is no Shift. */
export function TableTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const c = useTable(paper, edit);
  if (!c) return null;
  const wide = 'justify-start gap-2 px-2';
  return (
    <div role="toolbar" aria-label={t('examPaper.grid.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground" aria-live="polite">{c.name}</span>
      {AXES.map(([name, add, remove, key]) => (
        <span key={name} className="flex items-center">
          <span className="ps-1.5 text-xs" aria-hidden>{t(`examPaper.grid.${name}`)}</span>
          <Tool keepFocus label={t(`examPaper.grid.${add}`)} disabled={c.full[key]} onClick={() => c.act(add, c.single)}><Plus className="size-3.5" aria-hidden /></Tool>
          <Tool keepFocus label={t(`examPaper.grid.${remove}`)} disabled={c.only[key]} onClick={() => c.act(remove, c.single)}><Trash2 className="size-3.5" aria-hidden /></Tool>
        </span>
      ))}
      <Separator />
      <Tool keepFocus label={t('examPaper.grid.merge')} disabled={!c.merge.can} onClick={c.merge.run}><TableCellsMerge className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.split')} disabled={!c.split.can} onClick={c.split.run}><TableCellsSplit className="size-4" aria-hidden /></Tool>
      <MenuTool keepFocus label={t('examPaper.grid.choose')} trigger={<SquareDashedMousePointer className="size-4" aria-hidden />}>
        <div className="grid gap-1 p-1">
          <Tool keepFocus label={t('examPaper.grid.growColumn')} disabled={!c.growColumn.can} onClick={c.growColumn.run} className={wide}>
            <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden />{t('examPaper.grid.growColumn')}
          </Tool>
          <Tool keepFocus label={t('examPaper.grid.growRow')} disabled={!c.growRow.can} onClick={c.growRow.run} className={wide}>
            <ArrowDown className="size-4" aria-hidden />{t('examPaper.grid.growRow')}
          </Tool>
          <Tool keepFocus label={t('examPaper.grid.chooseOne')} disabled={!c.oneCell.can} onClick={c.oneCell.run} className={wide}>
            <X className="size-4" aria-hidden />{t('examPaper.grid.chooseOne')}
          </Tool>
          <p className="max-w-56 whitespace-normal px-2 text-xs text-muted-foreground">{t('examPaper.grid.chooseHint')}</p>
        </div>
      </MenuTool>
      <MenuTool keepFocus label={t('examPaper.grid.size')} trigger={<UnfoldHorizontal className="size-4" aria-hidden />}>
        <div className="grid gap-1 p-1">
          <div className="flex items-center gap-1"><span className="min-w-24 px-2 text-xs">{t('examPaper.grid.width')}</span><ColumnWidth c={c} /></div>
          <div className="flex items-center gap-1"><span className="min-w-24 px-2 text-xs">{t('examPaper.grid.height')}</span><RowHeight c={c} /></div>
          <p className="max-w-64 whitespace-normal px-2 text-xs text-muted-foreground">{t('examPaper.grid.sizeHint')}</p>
        </div>
      </MenuTool>
      <MenuTool keepFocus label={t('examPaper.picture.label')} trigger={<ImagePlus className="size-4" aria-hidden />}>
        <div className="grid gap-1 p-1">
          <Tool keepFocus label={t('examPaper.grid.picture')} onClick={c.picture.add} className={wide}><ImagePlus className="size-4" aria-hidden />{t('examPaper.grid.picture')}</Tool>
          <div className="flex items-center gap-1"><CellPicture c={c} /></div>
        </div>
      </MenuTool>
      <MenuTool keepFocus label={t('examPaper.grid.borders')} trigger={<Grid2x2 className="size-4" aria-hidden />}>
        <div className="grid gap-1 p-1">
          {TABLE_BORDERS.map(([value, Icon]) => (
            <Tool key={value} keepFocus label={t(`examPaper.grid.border.${value}`)} pressed={(c.table.borders ?? 'all') === value} onClick={() => c.apply(setBorders(c.table, value))} className={wide}>
              <Icon className="size-4" aria-hidden />{t(`examPaper.grid.border.${value}`)}
            </Tool>
          ))}
        </div>
      </MenuTool>
      <MenuTool keepFocus label={t('examPaper.grid.shading')} trigger={swatch(PaintBucket, c.shade ? `#${c.shade}` : undefined)}>
        <div className="grid gap-1 p-1">
          <Tool keepFocus label={t('examPaper.grid.shadingNone')} pressed={!c.shade} onClick={() => c.setShade(null)} className={wide}>
            <X className="size-4" aria-hidden />{t('examPaper.grid.shadingNone')}
          </Tool>
          <div className="grid grid-cols-4 gap-0.5">{TABLE_SHADES.map((value) => <Shade key={value} c={c} value={value} />)}</div>
        </div>
      </MenuTool>
      <Separator />
      {SIDES.map(([side, Icon]) => (
        <Tool key={side} keepFocus label={t(`examPaper.writing.${side}`)} pressed={c.align === side} onClick={() => c.act(side)}><Icon className="size-4" aria-hidden /></Tool>
      ))}
      <Separator />
      <Tool keepFocus label={t('examPaper.grid.header')} pressed={c.table.header} disabled={!headerAllowed(c.table)} onClick={() => c.act('header')}><PanelTop className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.picture.up')} shortcut="Alt ↑" disabled={!c.move.up} onClick={() => c.act('up')}><MoveUp className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.picture.down')} shortcut="Alt ↓" disabled={!c.move.down} onClick={() => c.act('down')}><MoveDown className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.exit')} shortcut="Escape" onClick={() => c.act('exit')}><ArrowDown className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.grid.remove')} className="text-destructive" onClick={() => c.act('remove')}><Trash2 className="size-4" aria-hidden /></Tool>
    </div>
  );
}

/**
 * The chosen picture's tools: its width, its side, the text beside it, its
 * edges cut, a paragraph up or down, writing after it, removing it. In the
 * ribbon's « Format de l'image », or on a phone floating under it.
 */
export function ImageTools({ paper, edit, ribbon }: { paper: ExamPaper; edit: PaperEdit; ribbon?: boolean }) {
  const { t } = useTranslation();
  const [cropping, setCropping] = useState(false);
  const editor = edit.writing?.image;
  const id = editor?.active;
  const kept = paper.freeBlocks?.find((block) => block.id === id);
  if (!editor || !id || kept?.kind !== 'image') return null;
  // As this page shows it: one on its side may show it narrower.
  const setup = pageSetup(paper.header);
  const image = shownImage(kept, setup);
  const act = (action: Parameters<typeof editor.action>[1]) => () => editor.action(id, action);
  const siblings = writingAt(paper, image.partId, image.beforeQuestionId);
  const hasText = siblings[siblings.indexOf(kept) + 1]?.kind === 'text';
  const wrapLabel = t(hasText || image.wrap ? 'examPaper.picture.wrap' : 'examPaper.picture.wrapNoText');
  const wrapped = Boolean(image.wrap) && hasText;
  const canUp = Boolean(moveFreeBlock(paper, id, 'up'));
  const canDown = Boolean(moveFreeBlock(paper, id, 'down'));
  const size = (
    <>
      <Tool keepFocus label={t('examPaper.picture.smaller')} shortcut="-" disabled={image.width <= imageMinWidth(image)} onClick={act('smaller')}><ZoomOut className="size-4" aria-hidden /></Tool>
      <span className="min-w-12 text-center text-xs tabular-nums" aria-label={t('examPaper.picture.width')}>{Math.round(image.width)} %</span>
      <Tool keepFocus label={t('examPaper.picture.larger')} shortcut="+" disabled={image.width >= Math.min(imageMaxWidth(image), Math.floor(widestImage(image.ratio, setup)))} onClick={act('larger')}><ZoomIn className="size-4" aria-hidden /></Tool>
    </>
  );
  const sides = SIDES.map(([side, Icon]) => (
    <Tool key={side} keepFocus label={t(`examPaper.writing.${side}`)} pressed={image.align === side} onClick={act(side)}><Icon className="size-4" aria-hidden /></Tool>
  ));
  const dialog = <CropPictureDialog image={image} open={cropping} onClose={() => setCropping(false)} onCrop={(crop) => editor.crop(id, crop)} />;
  if (ribbon) return (
    <>
      <RibbonGroup label={t('examPaper.ribbon.size')} upper={size}
        lower={<RibbonTool icon={Crop} label={t('examPaper.picture.crop')} pressed={Boolean(image.crop)} onClick={() => setCropping(true)} />} />
      <RibbonGroup label={t('examPaper.ribbon.position')} upper={sides}
        lower={<RibbonTool icon={TextWrap} label={wrapLabel} text={t('examPaper.picture.wrap')} pressed={wrapped} disabled={!hasText && !image.wrap} onClick={act('wrap')} />} />
      <RibbonGroup label={t('examPaper.writing.move')}
        upper={<RibbonTool icon={MoveUp} label={t('examPaper.picture.up')} hint="Alt ↑" disabled={!canUp} onClick={act('up')} />}
        lower={<RibbonTool icon={MoveDown} label={t('examPaper.picture.down')} hint="Alt ↓" disabled={!canDown} onClick={act('down')} />} />
      <RibbonGroup label={t('examPaper.picture.label')}
        upper={<RibbonTool icon={ArrowDown} label={t('examPaper.picture.exit')} hint="Escape" onClick={act('exit')} />}
        lower={<RibbonTool icon={Trash2} label={t('examPaper.picture.remove')} text={t('examPaper.ribbon.remove')} hint="Delete" danger onClick={act('remove')} />} />
      {dialog}
    </>
  );
  return (
    <div role="toolbar" aria-label={t('examPaper.picture.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.picture.label')}</span>
      {size}
      <Separator />
      {sides}
      <Tool keepFocus label={wrapLabel} pressed={wrapped} disabled={!hasText && !image.wrap} onClick={act('wrap')}><TextWrap className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.picture.crop')} pressed={Boolean(image.crop)} onClick={() => setCropping(true)}><Crop className="size-4" aria-hidden /></Tool>
      {dialog}
      <Separator />
      <Tool keepFocus label={t('examPaper.picture.up')} shortcut="Alt ↑" disabled={!canUp} onClick={act('up')}><MoveUp className="size-4" aria-hidden /></Tool>
      <Tool keepFocus label={t('examPaper.picture.down')} shortcut="Alt ↓" disabled={!canDown} onClick={act('down')}><MoveDown className="size-4" aria-hidden /></Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.picture.exit')} shortcut="Escape" className="gap-1 px-2" onClick={act('exit')}><ArrowDown className="size-4" aria-hidden />{t('examPaper.picture.exit')}</Tool>
      <Tool keepFocus label={t('examPaper.picture.remove')} shortcut="Delete" className="text-destructive" onClick={act('remove')}><Trash2 className="size-4" aria-hidden /></Tool>
    </div>
  );
}

/** The chosen answer area's tools: its number of lines, its ruling, up or down with its instruction, writing after it, removing it. */
export function LinesTools({ paper, edit }: { paper: ExamPaper; edit: PaperEdit }) {
  const { t } = useTranslation();
  const editor = edit.writing?.lines;
  const id = editor?.active;
  const area = paper.freeBlocks?.find((block) => block.id === id);
  if (!editor || !id || area?.kind !== 'lines') return null;
  const act = (action: Parameters<typeof editor.action>[1]) => () => editor.action(id, action);
  return (
    <div role="toolbar" aria-label={t('examPaper.answer.label')} className={FLYOUT}>
      <span className="px-1.5 text-xs font-medium text-muted-foreground">{t('examPaper.answer.label')}</span>
      <Tool keepFocus label={t('examPaper.answer.fewer')} shortcut="-" disabled={area.count <= FREE_LINES.min} onClick={act('fewer')}>
        <Minus className="size-4" aria-hidden />
      </Tool>
      <NumberField className="h-8 w-12 px-1 text-center tabular-nums" aria-label={t('examPaper.answer.count')} value={area.count}
        min={FREE_LINES.min} max={FREE_LINES.max} onValue={(count) => editor.count(id, Math.round(count))} />
      <Tool keepFocus label={t('examPaper.answer.more')} shortcut="+" disabled={area.count >= FREE_LINES.max} onClick={act('more')}>
        <Plus className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <div role="radiogroup" aria-label={t('examPaper.question.ruling')} className="flex items-center gap-0.5">
        {FREE_LINES_RULING_VALUES.map((ruling) => (
          <button key={ruling} type="button" role="radio" aria-checked={area.ruling === ruling} onMouseDown={(event) => event.preventDefault()}
            onClick={act(ruling)} className={cn(TOOL, 'px-2 text-xs', area.ruling === ruling && 'bg-primary text-primary-foreground hover:bg-primary')}>
            {t(ruling === 'box' ? 'examPaper.answer.box' : `examPaper.question.rulings.${ruling}`)}
          </button>
        ))}
      </div>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.keepHint')} pressed={area.keep === true} className="gap-1 px-2 text-xs" onClick={act('keep')}>
        <Link2 className="size-4" aria-hidden />{t('examPaper.answer.keep')}
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.up')} shortcut="Alt ↑" disabled={!moveFreeLines(paper, id, 'up')} onClick={act('up')}>
        <MoveUp className="size-4" aria-hidden />
      </Tool>
      <Tool keepFocus label={t('examPaper.answer.down')} shortcut="Alt ↓" disabled={!moveFreeLines(paper, id, 'down')} onClick={act('down')}>
        <MoveDown className="size-4" aria-hidden />
      </Tool>
      <Separator />
      <Tool keepFocus label={t('examPaper.answer.exit')} shortcut="Escape" className="gap-1 px-2" onClick={act('exit')}>
        <ArrowDown className="size-4" aria-hidden />{t('examPaper.answer.exit')}
      </Tool>
      <Tool keepFocus label={t('examPaper.answer.remove')} shortcut="Delete" className="text-destructive" onClick={act('remove')}>
        <Trash2 className="size-4" aria-hidden />
      </Tool>
    </div>
  );
}
