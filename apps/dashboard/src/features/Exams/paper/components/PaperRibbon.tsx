'use client';

import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, FileCheck2, FileDown, FileText, FileUp, History, Keyboard, LayoutTemplate, Minimize2, Pin, Printer, Redo2, Search, Send, Undo2, SlidersHorizontal } from 'lucide-react';
import { cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, NButton, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { BackLink, PaperStatusBadge, PaperTitle, SaveState, type PaperFile } from './BuilderHeader';
import { ImageTools, TableDesignTools, TableLayoutTools } from './ObjectTools';
import type { PaperFindBar } from './PaperFind';
import type { PaperEditBar, PrintKind } from './PreviewPanel';
import { HINT_DELAY, Tool, TOOL } from './paperTools';
import { RibbonFit, RibbonTool, useFit } from './ribbonLayout';
import { HomeTools, InsertTools, LayoutTools, QuestionContent, ReviewTools } from './ribbonTabs';
import { useStyleTarget } from './styleTarget';
import { keepWriting, type Target } from './WritingTools';

/** The ribbon's regular tabs, as Word's: the writing first, what is put on the paper, its pages, then what is checked. */
const TABS = ['home', 'insert', 'layout', 'review'] as const;
/** The tabs of what is chosen on the paper, the first of them shown as it is chosen. */
const CONTEXT_TABS = { table: ['tableLayout', 'tableDesign'], picture: ['picture'], question: ['question'] } as const;
type RegularTab = (typeof TABS)[number];
type ContextKind = keyof typeof CONTEXT_TABS;
type ContextTab = (typeof CONTEXT_TABS)[ContextKind][number];
type AnyTab = RegularTab | ContextTab;
const isRegular = (name: AnyTab): name is RegularTab => (TABS as readonly string[]).includes(name);

/** What the paper's file can do, the same from Fichier as from Imprimer. */
export type FileActions = {
  onPrint: (kind: PrintKind) => void;
  onExport?: (kind: PrintKind) => void;
  exportKey?: boolean;
};

/** The pupils' paper, whatever is shown on screen, then the answer key as entries of their own: printed, and as Word files. */
export function PrintItems({ onPrint, onExport, exportKey }: FileActions) {
  const { t } = useTranslation();
  return (
    <>
      <DropdownMenuItem onSelect={() => onPrint('pupil')}><FileText className="size-4" aria-hidden />{t('examPaper.menu.print')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden />{t('examPaper.menu.printKey')}</DropdownMenuItem>
      {onExport && <DropdownMenuItem onSelect={() => onExport('pupil')}><FileDown className="size-4" aria-hidden />{t('examPaper.export.word')}</DropdownMenuItem>}
      {onExport && exportKey && <DropdownMenuItem onSelect={() => onExport('key')}><FileDown className="size-4" aria-hidden />{t('examPaper.export.key')}</DropdownMenuItem>}
    </>
  );
}

/** A menu of the strip. Escape puts the caret back in the text it was in, as Word's menus do. */
export function StripMenu({ trigger, children, ...content }: { trigger: ReactNode } & ComponentProps<typeof DropdownMenuContent>) {
  const { target } = useStyleTarget();
  const typing = useRef<Target | null>(null);
  const escaped = useRef(false);
  // Read before the menu takes the focus, which lets the text go.
  const remember = () => { typing.current = target; };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild onPointerDownCapture={remember} onKeyDownCapture={remember}>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent className="w-64" {...content}
        onEscapeKeyDown={() => { escaped.current = true; }}
        onCloseAutoFocus={(event) => {
          if (escaped.current) {
            typing.current?.restore?.();
            if (document.activeElement?.closest('[data-writing]')) event.preventDefault();
          }
          escaped.current = false;
        }}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Fichier: the import, the templates, then print and Word. A reader has what they may print, and the shortcuts. */
export function FileMenu({ file, actions, onShortcuts, compact }: { file: PaperFile; actions: FileActions; onShortcuts?: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <StripMenu align="start" trigger={(
      <button type="button" className={cn(TOOL, !compact && 'px-2.5 text-[13px] text-foreground')} aria-label={t('examPaper.ribbon.file')}>
        {compact ? <FileText className="size-4" aria-hidden /> : t('examPaper.ribbon.file')}
      </button>
    )}>
      {file.onOpenWord && <DropdownMenuItem onSelect={file.onOpenWord}><FileUp className="size-4" aria-hidden />{t('examPaper.word.menu')}</DropdownMenuItem>}
      {file.onTemplates && <DropdownMenuItem onSelect={file.onTemplates}><LayoutTemplate className="size-4" aria-hidden />{t('examPaper.templates.open')}</DropdownMenuItem>}
      {file.onVersions && <DropdownMenuItem onSelect={file.onVersions}><History className="size-4" aria-hidden />{t('examPaper.versions.title')}</DropdownMenuItem>}
      {file.onOpenWord && file.onOptions && <DropdownMenuItem onSelect={file.onOptions}><SlidersHorizontal className="size-4" aria-hidden />{t('examPaper.file.options')}</DropdownMenuItem>}
      {(file.onOpenWord || file.onTemplates) && <DropdownMenuSeparator />}
      <PrintItems {...actions} />
      {onShortcuts && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={onShortcuts}><Keyboard className="size-4" aria-hidden />{t('examPaper.menu.shortcuts')}</DropdownMenuItem></>}
    </StripMenu>
  );
}

/** Kept on this device: whether the ribbon is folded to its tabs. */
const FOLDED_KEY = 'sms.examPaper.ribbonFolded';

/** The ribbon's fold, remembered on this device alone; storage refused, it opens unfolded every time. */
function useFolded() {
  const [folded, setFolded] = useState(() => {
    try { return window.localStorage.getItem(FOLDED_KEY) === '1'; } catch { return false; }
  });
  const fold = useCallback((next: boolean) => {
    setFolded(next);
    try { if (next) window.localStorage.setItem(FOLDED_KEY, '1'); else window.localStorage.removeItem(FOLDED_KEY); } catch { /* Folded for this visit. */ }
  }, []);
  return [folded, fold] as const;
}

const menuOpen = () => document.querySelector('[role="dialog"], [role="menu"]') !== null;

/**
 * The paper's ribbon on a computer, as Word's: a strip with the way back, the
 * file's menu, the tabs and the paper's state, over two rows of commands. It
 * stays in place, and the same height, whatever the tab, while the paper
 * scrolls under it. What is chosen on the paper (a table, a picture, a
 * question) brings its own tabs, gone with it. Folded, only the strip is
 * left, and a tab opens its commands over the paper for a moment.
 */
export function PaperRibbon({ paper, file, actions, questionId, questionName, showKey, onShowKey, focusView, onFocusView, onShortcuts, find, edit }: {
  paper: ExamPaper;
  file: PaperFile;
  actions: FileActions;
  /** The open question, and its name in the editor, « 2 » or « 2b ». */
  questionId: string | null;
  questionName?: string;
  showKey: boolean;
  onShowKey: (show: boolean) => void;
  focusView: boolean;
  onFocusView: (on: boolean) => void;
  onShortcuts: () => void;
  find?: PaperFindBar;
  /** Absent when reading only: the strip alone. */
  edit?: PaperEditBar;
}) {
  const { t, language } = useTranslation();
  const { target } = useStyleTarget();
  const root = useRef<HTMLDivElement>(null);

  // ---- the tab ------------------------------------------------------------
  const [regular, setRegular] = useState<RegularTab>('home');
  const tableId = edit?.onPaper.writing?.table?.active?.id;
  const imageId = edit?.onPaper.writing?.image?.active;
  // What is still on the paper: a table undone while chosen has no tabs.
  const there = (id: string | null | undefined) => Boolean(id && paper.freeBlocks?.some((block) => block.id === id));
  const kind: ContextKind | null = !edit ? null : there(tableId) ? 'table' : there(imageId) ? 'picture' : questionId ? 'question' : null;
  const contextTabs: readonly ContextTab[] = kind ? CONTEXT_TABS[kind] : [];
  const [chosen, setChosen] = useState<ContextTab | null>(null);
  // Another kind of object chosen opens its first tab; another of the same kind leaves the tab the teacher is on.
  const [seen, setSeen] = useState<ContextKind | null>(null);
  if (seen !== kind) { setSeen(kind); setChosen(contextTabs[0] ?? null); }
  const tab: AnyTab = chosen && contextTabs.includes(chosen) ? chosen : regular;
  const tabs: AnyTab[] = [...TABS, ...contextTabs];
  const tabName = (name: AnyTab) => t(`examPaper.ribbon.${name}`);

  // ---- folded -------------------------------------------------------------
  const [folded, setFolded] = useFolded();
  const [peek, setPeek] = useState(false);
  const editing = Boolean(edit);
  const shown = editing && (!folded || peek);
  /** A field or a button of the commands gives the focus back to the text before they go; tells whether it had it. */
  const giveBack = useCallback(() => {
    if (!document.activeElement?.closest('#ribbon-tools')) return false;
    target?.restore?.();
    return !document.activeElement?.closest('#ribbon-tools');
  }, [target]);
  const fold = useCallback((next: boolean) => {
    if (next) giveBack();
    setFolded(next);
    setPeek(false);
  }, [giveBack, setFolded]);
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F1' || !(event.ctrlKey || event.metaKey) || menuOpen()) return;
      event.preventDefault();
      fold(!folded);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, fold, folded]);
  useEffect(() => {
    if (!peek) return;
    // Heard before anything else: an open menu takes the Escape, or the click beside it, first; then the commands go, and nothing on the paper with them.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || menuOpen()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      // A value being typed (the size) is given up first, as with the commands always there; the next Escape closes them.
      const typing = document.activeElement instanceof HTMLInputElement;
      if (giveBack() && typing) return;
      setPeek(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (menuOpen() || (event.target instanceof Node && root.current?.contains(event.target))) return;
      setPeek(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPointer, true); };
  }, [giveBack, peek]);

  const choose = (name: AnyTab) => {
    // A field of the tab left (the size being typed) gives the focus back to the text.
    if (name !== tab) giveBack();
    if (isRegular(name)) { setRegular(name); setChosen(null); } else setChosen(name);
  };
  const click = (name: AnyTab) => {
    choose(name);
    if (folded) setPeek(name !== tab || !peek);
  };
  const onTabKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const turned = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : step ? (tabs.indexOf(tab) + step * turned + tabs.length) % tabs.length : null;
    if (next === null) return;
    event.preventDefault();
    choose(tabs[next]);
    event.currentTarget.querySelector<HTMLElement>(`#ribbon-tab-${tabs[next]}`)?.focus();
  };

  // ---- the room -----------------------------------------------------------
  const strip = useFit([language, contextTabs.join(), file.examLabel, file.status, file.save.status === 'failed' || file.save.status === 'conflict', focusView, editing].join('|'), 5);
  const tools = useFit([language, tab, shown].join('|'), 4);
  const wide = strip.level < 4;

  const tabButton = (name: AnyTab) => (
    <button key={name} type="button" role="tab" id={`ribbon-tab-${name}`} aria-selected={tab === name} aria-controls={shown ? 'ribbon-tools' : undefined} tabIndex={tab === name ? 0 : -1}
      onMouseDown={(event) => event.preventDefault()} onClick={() => click(name)}
      onDoubleClick={isRegular(name) ? () => fold(!folded) : undefined}
      className={cn('relative h-full shrink-0 whitespace-nowrap px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
        'after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full aria-selected:text-foreground aria-selected:after:bg-primary',
        !isRegular(name) && 'text-primary aria-selected:text-primary')}>
      {tabName(name)}
    </button>
  );
  const historyTool = (label: string, shortcut: string, can: boolean, run: () => void, Icon: typeof Undo2) => (
    <div className="flex h-[30px] items-center [&>button]:h-7">
      <Tool keepFocus label={label} shortcut={shortcut} disabled={!can} onClick={run}><Icon className="size-4 rtl:-scale-x-100" aria-hidden /></Tool>
    </div>
  );

  return (
    // All of it is the writing's tools: a click, or the focus, in it leaves the text the one they act on.
    <div ref={root} data-writing-tools="" className="relative z-40 shrink-0 border-b bg-card" onBlur={keepWriting(target)}>
      <div ref={strip.ref} className={cn('flex h-[34px] items-center gap-1 overflow-hidden px-1.5 [&>button]:h-7', editing && 'border-b')}>
        <BackLink owner={file.owner} />
        <FileMenu file={file} actions={actions} onShortcuts={editing ? undefined : onShortcuts} />
        {editing && (wide ? (
          <div role="tablist" aria-label={t('examPaper.ribbon.label')} className="flex h-full shrink-0" onKeyDown={onTabKey}>{tabs.map(tabButton)}</div>
        ) : (
          <StripMenu align="start" trigger={(
            <button type="button" aria-label={`${t('examPaper.ribbon.label')} : ${tabName(tab)}`} className={cn(TOOL, 'gap-1 px-2 text-[13px] text-foreground')}>
              {tabName(tab)}<ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
            </button>
          )}>
            {tabs.map((name) => (
              <DropdownMenuItem key={name} onSelect={() => click(name)} className={cn(name === tab && 'font-semibold text-primary')}>{tabName(name)}</DropdownMenuItem>
            ))}
          </StripMenu>
        ))}
        <div className={cn('flex flex-1 justify-center px-2', wide ? 'min-w-28' : 'min-w-16')}><PaperTitle examLabel={file.examLabel} onDetails={file.onDetails} /></div>
        {strip.level < 3 && <PaperStatusBadge status={file.status} />}
        <span className="flex shrink-0 px-1"><SaveState {...file.save} short={strip.level >= 2} keepRoom={editing} /></span>
        {!editing && find && <RibbonTool icon={Search} label={t('examPaper.find.title')} hint="Ctrl F" text={null} onClick={() => find.open(false)} />}
        {!editing && <RibbonTool icon={FileCheck2} label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKey(!showKey)} />}
        {focusView && <RibbonTool icon={Minimize2} label={t('examPaper.ribbon.focusExit')} text={null} onClick={() => onFocusView(false)} />}
        <StripMenu align="end" trigger={(
          <button type="button" className={cn(TOOL, 'gap-1 px-2 text-foreground')} aria-label={t('examPaper.preview.print')}>
            <Printer className="size-4" aria-hidden />{strip.level < 1 && <span className="text-[13px]">{t('examPaper.preview.print')}</span>}<ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
          </button>
        )}><PrintItems {...actions} /></StripMenu>
        {file.onPublish && (
          <SimpleTooltip delayDuration={HINT_DELAY} content={t('examPaper.actions.publish')}>
            <NButton type="button" size="sm" autoLoading={false} className="h-7 shrink-0 gap-1.5 px-2.5" onClick={file.onPublish} aria-label={t('examPaper.actions.publish')}>
              <Send className="size-3.5" aria-hidden />{strip.level < 5 && t('examPaper.actions.publish')}
            </NButton>
          </SimpleTooltip>
        )}
        {editing && (
          <Tool keepFocus label={t(folded ? 'examPaper.ribbon.unfold' : 'examPaper.ribbon.fold')} shortcut="Ctrl F1" onClick={() => fold(!folded)}>
            {folded ? <Pin className="size-4" aria-hidden /> : <ChevronUp className="size-4" aria-hidden />}
          </Tool>
        )}
      </div>
      {edit && shown && (
        <RibbonFit.Provider value={tools.level}>
          <div ref={tools.ref} id="ribbon-tools" role="tabpanel" aria-labelledby={wide ? `ribbon-tab-${tab}` : undefined} aria-label={wide ? undefined : tabName(tab)}
            className={cn('flex h-[78px] items-stretch overflow-x-auto overflow-y-hidden bg-card [scrollbar-width:none]', folded && 'absolute inset-x-0 top-full border-b shadow-lg')}>
            <div role="group" aria-label={t('examPaper.ribbon.history')} className="shrink-0 border-e px-1">
              {historyTool(t('examPaper.menu.undo'), 'Ctrl Z', edit.canUndo, edit.onUndo, Undo2)}
              {historyTool(t('examPaper.menu.redo'), 'Ctrl Y', edit.canRedo, edit.onRedo, Redo2)}
            </div>
            {tab === 'home' && <HomeTools edit={edit} find={find} showKey={showKey} onShowKey={onShowKey} />}
            {tab === 'insert' && <InsertTools paper={paper} questionId={questionId} questionName={questionName} edit={edit} />}
            {tab === 'layout' && <LayoutTools paper={paper} questionId={questionId} questionName={questionName} edit={edit} />}
            {tab === 'review' && <ReviewTools edit={edit} find={find} showKey={showKey} onShowKey={onShowKey} onShortcuts={onShortcuts} focusView={focusView} onFocusView={onFocusView} />}
            {tab === 'tableLayout' && <TableLayoutTools paper={paper} edit={edit.onPaper} />}
            {tab === 'tableDesign' && <TableDesignTools paper={paper} edit={edit.onPaper} />}
            {tab === 'picture' && <ImageTools ribbon paper={paper} edit={edit.onPaper} />}
            {tab === 'question' && <>{edit.ribbonTools}<QuestionContent paper={paper} questionId={questionId} questionName={questionName} edit={edit} /></>}
          </div>
        </RibbonFit.Provider>
      )}
    </div>
  );
}
