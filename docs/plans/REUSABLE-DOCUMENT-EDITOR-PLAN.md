# Reusable document editor · `najm-editor`

**Next delivery, 29 December 2026.** Follow the [continuous editing plan](CONTINUOUS-DOCUMENT-EDITING-PLAN.md), starting with [F1, moving between questions](CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f1-move-through-existing-questions-with-the-keyboard). School now pins `najm-editor@0.5.7`. The milestones below record the earlier integration and shared package work.

**Integration status, 26 December 2026.** School used `najm-editor@0.5.1` in all three manifests. Both exams and assessments open in the shared editor. `?editor=old` selects the previous view. W5 ruler tabs, numeric indents and W6 drawing controls are available. The [W7 import checks](#w7--word-papers-in-school) cover the changes to the School importer.

**First UI delivery · W0.** Keep the ribbon in reach while the paper scrolls. Then put font family, exact size and paragraph formatting where a Word user already looks for them. Preserve School’s two-row layout, commands and shortcuts when switching to the shared editor.

[Current Najm screen](editor-ui/najm-desktop.png) · [Current School screen](editor-ui/school-blank.png) · [Proposed light theme](editor-ui/proposed-light.png) · [Proposed phone view](editor-ui/proposed-phone.png)

![Proposed desktop view with a compact dark ribbon, two rows of commands, a white A4 assessment and a pinned status bar](editor-ui/proposed-dark.png)

*Design target, rendered in a browser at 1440 × 900. This is the School configuration after integration. The ruler and advanced formatting are later steps. The sample school and exam are fictional.*

## What Playwright showed

The walkthrough used the running Najm playground at `/editor`, `/editor/documents` and `/editor/invoice`, and School's production-mode exam builder with local fixture data. Playwright drove Chrome 159 on Windows. The multi-document example was added at `cd4f683`. The phone was a touch viewport. These were separate applications. School has no `najm-editor` dependency yet.

| Observed behavior | Change to make |
| --- | --- |
| [Najm at 1440 × 900](editor-ui/najm-desktop.png) puts 160 px of test controls above a 128 px ribbon. The sheet begins at y=304. After a 530 px scroll the tabs were at y=−369, [out of view](editor-ui/najm-scrolled.png). | Give writers a dedicated view. Keep the test controls on the existing diagnostic route. Pin the tabs and tools in the writing view. |
| On the pupil copy, focus started on the page body. Formatting became available after clicking the text. The four Home groups used about 579 of 1,048 px. Font offered Title, smaller, larger and B/I/U. | Use the free space for font and point-size fields, colour, highlight and styles. Put the caret in a new blank draft immediately. |
| [School at 1366 × 768](editor-ui/school-blank.png) starts the sheet at y=126. A blank assessment accepted typing immediately. Selecting the second line and pressing Ctrl+U kept the selection, activated **Souligné** and autosaved. | Preserve this first keystroke and visible feedback in the shared editor. Keep the school name, student details and marks on the printed sheet. |
| At [1024 px](editor-ui/school-1024.png) School folded groups while keeping Police and Paragraphe visible. At 768 px Paragraphe folded too. The tab bar stayed at y=1 while scrolling. [Arabic desktop](editor-ui/school-arabic.png) mirrored the controls. | Measure actual available width and translated labels. Fold the least frequent groups first. Keep one set of commands for wide, folded and touch layouts. |
| On a 412 × 915 touch viewport, [School](editor-ui/school-phone.png) fit A4 at 48%. A browser range over the first line measured about 9 px high. [Najm](editor-ui/najm-phone.png) kept readable text, but 1,213 px of tools occupied a 362 px strip. | Make writing reflow on phones. Provide a separate A4 preview and visible formatting controls near the keyboard. |
| In Najm, Ctrl+B, Alt+F10 and Escape preserved the selected calculation. Ctrl+F1 folded the ribbon from 128 to 36 px. Inserting a table opened [Table tools](editor-ui/najm-table.png) and Ctrl+Z removed it. | Keep these behaviors. Improve the controls around the existing commands. |

The School ribbon and writing-focus suites passed in development and production. An earlier playground run logged a hydration warning on generated IDs. The follow-up on `/editor/documents` showed no hydration warning and confirmed that Home, Insert and Layout control one visible panel. If the warning recurs, inspect the playground layout above the editor first. Physical phone keyboard behavior, installed school fonts and printed pages need separate checks.

## Delivery order

Deliver each step independently. For each one, give the owner a working example, a before/after view and the short check below. Use the existing editor and offline Word converter throughout.

| Stage | Najm | School |
| --- | --- | --- |
| E10a · Fix release | With owner approval, publish and verify the tested 0.2.2 archive. | Keep the current editor active. |
| W0 and E10b · Parallel work | Build the writing screen, fixed tools and first keystroke in the UI worktree. | Pin published 0.2.2, implement the adapter and run the E0 comparisons. |
| W1–W4 · UI work | Deliver Home, phone editing, file and insertion actions, then page view and print in that order. | Continue adapter and read-only preview checks against the published pin. |
| UI release | Propose **0.3.0** for W0–W4. Ask the owner before changing the minor version or publishing. | Pin the approved, published UI version and repeat the adapter and output checks. |
| E11 · Rollout | Support the tested public API. | Connect teacher actions and switch exams and assessments after the checks pass. |
| W5 · Later increments | Add advanced typography and document aids individually. | Enable only the features that survive the paper round trip. |

School needs a verified publication before installing the package. The Najm team can start W0 in isolation while release approval is pending. Keep W0–W4 out of the 0.2.2 fix release.

### Where to work

| Work | Working tree |
| --- | --- |
| W0–W5 and playground changes | Use a dedicated Najm worktree at `%USERPROFILE%\source\najm-editor-ui` on `feat/najm-editor-ui`. Create it in an authorized Najm development session from `50b05e6` on `feat/najm-editor`, or from the verified 0.2.2 release commit when available. If started early, bring in the release commit before packaging the UI. |
| E10b and E11 | Use the School repository. School’s [read-only reference rule](../../AGENTS.md#local-najm-package-sources) still applies to `%USERPROFILE%\Desktop\najm`, including when a feature branch is checked out. Both local Najm trees stay outside School’s dependency graph. |

## W0. Open straight into writing

**First delivery.** In the [Najm UI worktree](#where-to-work), add `apps/playground/src/app/editor/write/page.tsx` as a clean example. Link to it from `/editor`. Keep `/editor/documents` for delayed saves, failures and document switching. Give the example a blank document and a bilingual sample. No account or School data is needed.

1. Mount one controlled `NDocumentEditor` with `ribbon`, a stable `documentId`, the current locale and one save owner. Start with the existing commands. Keep the compact toolbar as the default for embedded editors. Use the ribbon for the example. The `toolbar` override replaces it, so keep that path available to existing hosts.
2. Use a viewport-height grid with the tab strip, two command rows and captions, one scrolling workspace and a fixed status bar. Give the scrollable child `min-height: 0` and `min-width: 0`. Keep popovers outside clipping containers. When a side panel opens, recenter the sheet in the remaining space.
3. Merge Back, File, tabs, the editable title, save state and Print into one strip. Hide demo navigation, JSON controls, event logs and server switches in this view. School adds its draft badge and permission-aware **Publier** here. Remove any duplicate application heading. Leave the school's printed header untouched.
4. On a new editable desktop draft, use the editor handle’s `focus` with the first editable block and offsets `0, 0` once it is ready. Never create a saved edit just to show an empty line. On reopen restore a valid selection for that document. Respect read-only mode, dialogs and a user who already moved focus. On a phone, wait for the user's tap before showing the keyboard.
5. Adapt `src/react/NDocumentEditor.tsx`, `Ribbon.tsx` and scoped `src/styles.css` only where the host cannot supply the layout. Keep the frame optional. Use the host's theme tokens. Support charcoal tools with a white page and [light tools with the same page](editor-ui/proposed-light.png). Keep print colours independent of theme.

**Proposed desktop dimensions** at 100% browser zoom

| Element | Target |
| --- | --- |
| Single tab and action strip | 36–40 px, one active-tab indicator, title truncates before actions disappear |
| Ribbon | 78–84 px including captions, two rows, 16–18 px icons in 28–32 px controls, subtle group dividers |
| Paper | Centered A4 on a neutral workspace. First sheet starts within 140 px without ruler or 156 px with ruler at 1366 × 768 and wider |
| Status | 28–32 px. Current page, language, save feedback when collapsed, view and zoom. School supplies its counts and checks. |

**Check W0.** Open a blank draft, type `Exercice 1`, press Enter and type `Calcule chaque produit.` without clicking. Select the second line, underline it, undo and redo. Scroll to page two and fold the ribbon. The tools stay in reach, the caret remains visible and the document does not acquire an extra undo step. Repeat in development with Strict Mode and in production.

**Ribbon accessibility.** Mount two editors, one French and one Arabic. Each ribbon has one shared panel with a unique ID. After hydration and each tab change, check that the expanded tabs’ `aria-controls` resolves to the visible panel in that editor and that its `aria-labelledby` names the selected tab. When folded with the panel closed, the tabs should have no dangling reference. In compact mode check the selector’s `aria-controls` and the panel’s accessible name against the selected option.

**Status W0** — Built 2026-12-21 on `feat/najm-editor-ui` at `12bbd92`, in `%USERPROFILE%\source\najm-editor-ui`. Not pushed, merged or published. Manifests unchanged.
- **Package:** `layout="fill"`, a `status` bar (page in sight, language, host slots) and `ribbon={{ start, title, end }}` slots on the line of the tabs. Grips and the drop line follow a scrolling desk. The ribbon is 38 px of tabs over 82 px of tools, and `--ne-muted` and `--ne-field` let charcoal tools keep a white page.
- **Playground:** `/editor/write` with a blank draft and a bilingual sample, browser storage, first key on a new desktop draft, caret restored on reopening and reload, editable name, Print, charcoal/light themes, zoom and four interface languages.
- **Checks:** the W0 check passes at 1366 × 768 and 1440 × 900 in Next development (Strict Mode), and at 1366 × 768 with production React outside Next (the playground's own production build still stops on its sign-in type error). Measured: tabs 38 px, tools 82 px, first sheet at 132 px, status 30 px, the page itself never scrolls, opening and changing the look save nothing and add no step. Two new browser checks: the two-ribbon accessibility check (French and Arabic, folded and narrow) and the fill layout, whose grip check fails without the fix by 1,635 px. Unit 235, browser 81 of 81 (React 19 twice, React 18 once), API check, E4–E8 exit checks and the Next playground check pass.

## W1. Make Home familiar

Use the supplied Word reference for grouping and visual hierarchy. Keep the existing tab strip above two dense command rows, with one caption below each group. Show the current values and use a quiet pressed background. Reserve School's strongest action colour for publishing.

| Group | Upper row | Lower row |
| --- | --- | --- |
| Quick access | Undo | Redo |
| Presse-papiers | Paste with options, Cut | Format Painter, Copy |
| Police | Searchable font family, editable size in points, grow, shrink, clear | Bold, italic, underline, highlight and text colour. Add strike, subscript and superscript in W5. |
| Paragraphe | Bullets, numbering, outdent, indent, LTR, RTL | Left, centre, right, justify, line-spacing presets |
| Styles | Preview tiles across both rows | Normal and Titre first. Add Sous-titre and Consigne as presets in School. |
| Évaluation · School only | Question, Points | Corrigé, Plan |
| Édition | Find | Replace |

- Extend `src/react/Ribbon.tsx`, `items.tsx`, `Tools.tsx`, `icons.tsx` and `messages.ts`. The engine already accepts `font`, `pt`, `color`, `highlight`, `clear` and paragraph commands in `src/text/edit.ts`. Connect those before adding new data fields. Put Title in Styles. Keep the compact and custom toolbars working.
- Keep the existing line-spacing menu in W1. Automatic clears the override. The three explicit values are `compact`, `normal` and `airy`. Preserve the existing `before` and `after` paragraph gaps in points, including inside table cells. Leave numeric controls to W5.
- Use the host's font list and fallback stacks. Show the effective font and point size at the caret. An inherited default, a missing font and mixed selection need distinct states. Accept `11,5` and `11.5` where the locale permits, preserving the model's half-point precision. On invalid input keep the old size. Escape cancels, Enter commits once.
- Restore the selection after using a menu, colour palette or text field. A click on a toggle keeps typing focus. A collapsed selection sets pending formatting. Show mixed values without overwriting them. Keep Arabic text direction independent of interface direction and paragraph alignment.
- Make actions available by keyboard with visible focus, localized names, pressed states and shortcut hints. Keep Alt+F10, arrows, Home, End, Escape, Ctrl+F1, Ctrl+B/I/U and undo/redo. Pair glyphs with accessible names and tooltip shortcuts in French, Arabic, English and Spanish. Use logical spacing and mirror directional icons for RTL. Restore the selection after closing a group. Explain disabled actions where the reason is unclear.
- Use a 140–160 px font field and a 48–60 px size field at full width. Keep the same order while resizing. First compact Editing and Clipboard, then Styles and the host group. Keep font, size, B/I/U, alignment and direction directly reachable as long as they fit. Use a labeled group menu when space runs out. Prevent wrapping into a third row.

**Check W1.** Select only `ordre décroissant` and change its font, size, underline and highlight. Apply RTL and right alignment to one Arabic paragraph. Repeat inside a table cell and across paragraphs. Inspect the selection, undo each action once, reopen and compare the pupil PDF and DOCX. Changing the view or opening a menu must produce zero document saves.

Try all three presets and Automatic on a paragraph with 6 pt before and 12 pt after. Verify that both gaps survive undo, redo and a DOCX export and reimport. Automatic must restore inheritance.

**Status W1** — Built 2026-12-21 on `feat/najm-editor-ui` at `15b5264`. Not pushed, merged or published. Manifests unchanged.
- **Package:** Home is Historique · Presse-papiers (paste with or without formatting, cut, copy, format painter once or kept with a double press, Escape stops) · Police (searchable font field 150 px from the host's `fonts`, size field 56 px by half points accepting `11,5`, `11.5` and `١١٫٥`, larger and smaller by Word's steps, clear, B/I/U, highlight and font-colour palettes) · Paragraphe (lists, indents, LTR/RTL, alignment, spacing presets with Automatic) · Styles (Normal and Titre, plus the host's `styles` presets applied as one step) · Édition. Fields show the value at the caret and say inherited, missing or mixed; Enter sets once, Escape and unreadable sizes keep the old value, and focus returns to the words with the same selection. Shortcuts in tooltips and `aria-keyshortcuts`; disabled actions say why; undo, redo, indents and lists mirror in RTL. New engine commands `format { style }` (painter) and `format { preset }`, and `TextState.mixed`.
- **A change of behaviour:** a caret or words in a table cell keep the Home tab; the Table tab is offered and opens by itself only for selected cells or a picture, as in Word. Without this, font and size were out of reach while typing in a cell.
- **Folding:** Editing and Clipboard first, then Styles and host groups, then Paragraph; Font never folds; two rows, never a third, checked at every width down to the phone layout.
- **Checks:** four new browser checks drive Check W1: `ordre décroissant` alone gets Arial, 11.5 pt, underline and highlight with the selection kept after each, each undone once, the same after reopening and after DOCX export and reimport; an Arabic paragraph made RTL and right aligned with the interface staying LTR; the same in a table cell and across two paragraphs; the three presets and Automatic keep 6 pt before and 12 pt after through undo, redo and DOCX; opening the font list, a palette, the paste menu, folding and changing tab make no operation and no save. Package: 238 unit tests, 85 browser checks (React 19 twice, React 18 once), typecheck, API check (two new type names), E4–E8 exit checks, the playground check and the W0 check (development and production React). The pupil PDF comparison is not automated: printing goes through the same pages as before.
- **Left to School:** Sous-titre and Consigne as `styles`, and the Évaluation group (Question, Points, Corrigé, Plan) through `extensions`.

## W2. Make the phone usable for writing

[Current School phone view](editor-ui/school-phone.png) · [Current Najm phone view](editor-ui/najm-phone.png) · [Proposed phone view](editor-ui/proposed-phone.png)

1. Use the existing `view="auto"` or `view="flow"` for **Écriture** at narrow widths. Target readable 16–18 px body text at the normal setting. Offer **Aperçu A4** using the paginated view. A preview can scale down. Return to the same text anchor on exit. Screen zoom and reflow never rewrite paragraph sizes, margins or page breaks.
2. Keep the name, save state, print and overflow at the top. When editing, anchor a compact toolbar above the keyboard. Keep B/I/U, size, alignment, lists and More in reach with at least 44 px touch targets. Use a Home selector and **Insérer** for other groups. At 320–360 px move lower-priority controls into More. Avoid a long horizontal search for RTL or font size.
3. Open remaining tools in a sheet with **Texte**, **Paragraphe** and **Page**. Start with selected text when the caret is in writing. School's current **Mise en forme** sheet begins with whole-paper size and page settings. Label the scope before a change can affect the entire paper.
4. Account for the visual viewport, bottom safe area and keyboard. Keep the current line visible after a tap, selection, rotation or panel change. Wide tables scroll within their own region. Keep cell order and merged regions. Only independent calculation blocks may stack in writing view.

**Check W2.** At 360 and 412 px type French, set the next paragraph to RTL, insert an image, change a table cell, undo and switch to A4 and back. Keep the selected text, page count and marks. Repeat on a real phone with the keyboard open. At 768 and 1024 px test group folding, long French labels and mirrored Arabic menus.

**Status W2** — Built 2026-12-21 on `feat/najm-editor-ui` at `0d0fa4f`. Not pushed, merged or published. Manifests unchanged.
- **Package:** under 600 px the ribbon keeps the host's slots and the name on top, and its tools go to the foot of the editor (`Dock`) over the keyboard, read from the visual viewport as `--ne-keyboard` with the bottom safe area kept: tab list, undo, redo and **Insérer** over B/I/U, a size list (no keyboard over the page), alignment, lists and **Plus**, all 44 px; what has no room goes to More, measured, lists first (gone at 360 px). More opens **Texte · Paragraphe · Page**, starting with Texte, each with a scope line (« Le texte sélectionné », « Ce que vous tapez ensuite », « Ce paragraphe », « Les paragraphes sélectionnés », and « Tout le document » set apart). The caret line is kept above the tools after a tap, a selection, the keyboard, rotation or a sheet opening. `view` switches keep the caret, or the block at the top, in sight and write nothing. Wide tables scroll inside themselves in flow view, cells in order and merges kept, grips following. New slot `ribbon.below` for the host's **Écriture | Aperçu A4** switch.
- **Two editor bugs found and fixed:** a picture read from a file while the reader tapped elsewhere took the selection back; a tap on an empty line of a cell focused it without a caret, so typing was lost (reproduced at 412 px after inserting a picture). Each has a check that fails on the old code.
- **Playground:** `/editor/write` on a phone: back, name, save state, print and ⋯ (File and settings) on top, Écriture / Aperçu A4 under it, no status bar.
- **Checks:** Check W2 runs in the playground check at 360 and 412 px with a simulated keyboard: French typed, the next paragraph made RTL through More, a picture inserted, a cell changed and undone, a word selected, A4 and back with the same word selected, the same page count and nothing saved by switching; at 768 and 1024 px in French and Arabic, groups fold, names are whole, two rows, and Arabic group menus open mirrored. Package: 238 unit tests, 93 browser checks (React 19 twice, React 18 once; one wait in a new check fixed after a flaky run), typecheck, API check, E4–E8 exit checks, the playground check twice and the W0 check in development and production React. **Not done:** a real phone with its keyboard open; only the visual viewport was simulated. Independent calculation blocks stacking is School's, through its extension.

## W3. Put file and insertion actions where teachers expect them

| Location | Action |
| --- | --- |
| Fichier | New, Open Word, Save now or Retry, Save a Word copy, Print. Show recent documents and templates only when the host supplies them. Keep JSON and simulated failures in developer examples. |
| Accueil → Coller | Keep source formatting, use destination formatting or keep text only. Offer a keyboard paste hint when browser access is denied. One undo removes the entire paste. |
| Insertion | Table grid with live dimensions and a keyboard-accessible numeric dialog, picture, equation where supported, page break. School adds [answer lines, parts and reading text](editor-ui/school-insert.png). |
| Context tabs | Show table controls inside a cell and picture controls on image selection. Preserve access to Home for formatting. Keep crop, wrap, resize and move together. Put destructive actions apart from insertion. |
| Révision | Find and replace, keyboard help, host-provided checks. Keep Ctrl+F and Ctrl+H. Let a result scroll into view and Escape return to the selection. |

Reuse `apps/playground/src/app/editor/word.tsx`, the existing React dialogs, clipboard pipeline and `najm-editor/docx`. The host owns file pickers, saving and download names. Opening a Word file parses locally, shows a preview and identifies losses before replacement. Preserve the draft on failure or cancellation. Reconfirm omissions if the omitted block or picture changes. Keep the original file recoverable. No AI or online conversion service is required.

**Check W3.** Open a bilingual `.docx` with a table, lists, an equation and a picture. Cancel once, then confirm. Paste the existing Word fixture, inspect the underline boundary and undo. Insert a 3 × 3 table at the caret, merge two cells, insert a picture, resize and export. Reopen in the editor and check in desktop Word. Record layout differences separately from missing content. Verify that preview and cancellation send no document data to a converter.

**Status W3** — Built 2026-12-21 on `feat/najm-editor-ui` at `215ba15`. Not pushed, merged or published. Manifests unchanged.
- **Package:** a File menu the host fills (`ribbon.file`: actions, recent documents, templates, the editor's Print); an Insert tab with a table grid (size said as it grows, arrow keys, Enter, Tab to "Insert a table…") and the dialog for other sizes; paste with three choices (keep formatting, match the destination, words only); a Review tab with find and replace, the host's checks (`ribbon.checks`) and a shortcuts dialog (`Ctrl+/`); Picture and Table tabs grouped like Word's. Tools may target `tab: 'review'`. New types `FileMenu`, `RibbonAction`.
- **Fixes on the way:** menus, palettes and the grid opened from the keyboard now take the focus once placed (they were hidden while placed, so the focus went nowhere); on a phone the File menu drew under the tool line.
- **Playground:** `/editor/write` opens a Word file locally with a preview and its notices (Cancel, Insert at the caret, Replace), saves a Word copy with a confirmation for omissions, keeps recent documents and a template.
- **Check W3** runs in the playground check on `test/fixtures/w3-word.docx` (made in desktop Word: heading, French and Arabic, two lists, an equation, a 2 × 3 table, a picture): cancel leaves the draft, Replace then one undo, an old `.doc` refused with a message, the underline boundary kept on paste and undone, a 3 × 3 grid table with two cells merged, a picture enlarged, the copy saved, reopened and compared; no request but page loads.
- **Desktop Word on the saved copy:** nothing missing (tables, merge, equation, both pictures, four list paragraphs, 32 words). Layout differences only: the title bold, the equation's letters upright, the Arabic header cell right-aligned, grey-blue borders and taller rows.
- **Checks:** 240 unit tests; 96 browser checks (React 19 twice, React 18 once); typecheck; API check; E4–E8 exit checks; playground check twice; W0 check at 1366 × 768 and 1440 × 900.
- **Not done:** "equation where supported" in Insert stays School's own tool; no real phone tried.

## W4. Make page layout and printing predictable

- **Mise en page** exposes paper size, orientation, margins, page breaks, headers, footers and numbering. Label portrait and landscape in the active language. Keep exact units visible and open the existing Page Setup dialog for custom values. Double-click the header or footer to open the matching settings only when the host permits editing.
- **Affichage** offers page view, writing view, 100%, fit width, one page, a horizontal ruler and focus mode. The first ruler shows real printable bounds and units from page geometry. Keep it optional. Dragging margins or indents requires a separate undoable command. Reuse School's existing focused view and fold shortcut, with a visible exit and Escape.
- **Status and navigation** show the current page out of total, selection or language, zoom slider and reset. Add an optional outline with headings and search results. School connects its Plan, question count, duration, points and **À vérifier**. Selecting a warning jumps to the relevant block. Open side panes on demand and preserve the caret when they close.
- **Print** presents a recognizable preview, audience and page count. School defaults to the pupil copy and makes the authorized correction explicit. Freeze the requested output if the user changes document or audience while printing. Exclude toolbars, screen hints, hidden answers and selection marks. A missing image or overflow must be explained before continuing.

**Check W4.** Use the three-page merged-table fixture. Change orientation, undo, zoom, show the ruler, open Plan, enter focus mode and return. The same blocks appear on the same pages at different screen zooms. Start printing a pupil copy and immediately open the key. Inspect the body of the captured print frame and the PDF. Verify that the key is absent. Check the reverse case too.

**Status W4** — Built 2026-12-21. Rebased onto the W0–W3 review fixes (`0919157`, `fix/najm-editor-ui-w03`): `feat/najm-editor-ui` is now `215ba15` → `0919157` → `7d20c91` (W4). Not pushed, merged or published. Manifests unchanged.
- **Layout (« Mise en page »):** Margins, Orientation and Size menus that say their sizes (« Étroites · 12,7 mm de chaque côté »), the one in use checked, Page setup for others; New page; Header and footer, Page numbers. Each change is one undo step. A double click on the top or foot of a page opens that line in the dialog, unless read-only.
- **View (« Affichage »):** pages or writing, zoom out and in, 100 %, page width, one page; a ruler drawn from the page geometry (margins grey, a number every centimetre, in the document's direction), read-only; a navigation pane with the Title paragraphs, the words searched in their paragraph, and the host's own lines (`outline.groups`, e.g. À vérifier) each jumping to its block, closed by Escape with the caret back; a focus mode that hides the ribbon and status bar (tab kept), with a visible exit and Escape, told to the host by `onFocusMode`. Nothing in View changes the document or saves.
- **Status bar:** the selection in place of the language while there is one; a zoom slider with − and +, the percentage going back to page width. The playground's own zoom menu is removed.
- **Print:** `print({ preview: true })` shows the pages counted, says first what will not print as it should, and sends only from there; `print({ document, label })` prints another document (a pupil copy) named over the preview. Taken when asked: opening the key during the preview or the print never puts it on paper, and the reverse. With the ribbon, Ctrl+P and File › Print preview; `print()` alone prints at once as before.
- **Check W4** (package): `report()`, six pages with a merged table: orientation and undo, zoom 80 / 150 % and one page with every block on the same page and the same layout, the ruler's bounds, navigation, focus and back; pupil copy asked then key shown, and the reverse, read from the printed body; the toolbars, status, dialog and selection marks absent from it; a missing picture said before printing. Playground: the same on `/editor/write` with the template, nothing saved by viewing, and the printed pages rendered to a PDF with the same page count.
- **Checks after the rebase:** 240 unit tests; 108 browser checks (React 19 twice, React 18 once); typecheck; API check; playground check twice; E4–E7 exit checks; W0 check at 1366 × 768 and 1440 × 900 (its zoom and print steps updated). E8 (updated for the preview) passed in three of five runs; the other two failed only on React's hydration warning on the invoice page, as seen before W4.
- **Left for School:** its Plan, question count, duration, points and À vérifier go through `outline.groups` and the status bar's slots; pupil copy by default and the authorised key through `print({ document, label })`. Not done: dragging margins or indents on the ruler (a separate undoable command, W5), the PDF's text checked (only its page count), a real phone.
- **W4 review fixes (2026-12-21, after W5.1):** the nine findings of the W4 review fixed. (1) Each print request has its own id and abort signal: cancelled while its frame loads, nothing is sent and it cannot close a later preview. (2) Double click or double Enter on Print sends once. (3) The caret returns to the text after printing, same document only. (4) `onView` reports the seen view; the playground's Écriture/Aperçu switch follows the View tab and zooms. (5) On a phone, choosing Navigation closes the Plus sheet, and choosing a heading or result closes the overlay pane. (6) A dock button whose label is cut goes to Plus, in all four languages. (7) Navigation counts all results, draws 50 at a time with « Afficher N de plus ». (8) Escape closes Navigation from the text after a result. (9) One page subtracts the ruler. The reviewer's scripts pass (11/11 W4, 13/13 W0–W3); the cases are now in the package suite (two checks) and the playground check (360 and 412 px, four languages).

## W5. Add advanced Word tools in separate increments

The mockups show the eventual toolbar. Keep unfinished controls out of the first release.

1. **Typography.** Add strikethrough, subscript and superscript to ordinary text, then table cells. Keep math structures distinct. Cover schema compatibility, commands, mixed selections, HTML/Word paste, DOCX read/write, undo, preview and printing together.
2. **Numeric spacing.** Expose paragraph gaps through the existing `before` and `after` point fields. For exact line height or a multiplier such as 1.5, define a backward-compatible line-spacing representation, units and precedence over presets. Test older documents, table cells, layout, pagination, PDF and DOCX import and export before showing these options. Do not silently approximate a numeric value with a preset.
3. **Paragraph aids.** Add nonprinting marks, then borders and shading where the model supports them. Keep formatting marks outside stored text, selection offsets, copy and print. Add tab stops and draggable ruler markers only after round-trip tests.
4. **Styles.** Start with presets over existing formatting. Before introducing named document styles, specify inheritance, direct overrides, what Enter does after a heading and compatibility with old papers.
5. **Rulers, as in Word.** Added after the ruler review of 2026-12-21. Deliver in this order, each with its own check:
   1. *Alignment.* The ruler's margins are the sheet's at every zoom, scrolled, in either interface and page direction (done, see the status below).
   2. *Vertical ruler.* Beside each page in page view, in a column of its own that never covers the text, pinned horizontally, its marks starting again at each page and leaving the gap empty. Taken from the measured page positions. Deduct both rulers from Page width and One page. Hidden in writing view, never in preview, PDF, DOCX or print. Showing it is a view preference: no edit, no save, the caret kept.
   3. *Margins by dragging.* The four existing margin fields, from both rulers. A dotted guide and the measurement in centimetres while dragging. Clamped to a valid page. Escape cancels. Release is one `page` command and one undo step. Page setup stays the keyboard route.
   4. *Indent markers.* First-line and hanging triangles, the square moving both, and the end-indent triangle, for the paragraph at the caret, in the paragraph's direction. Before any of them, add backward-compatible length fields beside today's `indent` levels. Draw and measure them the same on screen and in print, and prove the Word round trip (`w:ind`).
   5. *Tab stops.* Left, centred, right, decimal and bar, from a selector in the rulers' corner. Click to place, drag to move, drag off to remove. Only after a paragraph `tabs` field, tab layout and the Word round trip (`w:tabs`) are tested.
   Use the tools' colours (charcoal with a charcoal ribbon), about 18 px thick at every zoom.
6. **School integration.** [Step 21](EXAM-PAPER-FREE-WRITING-PLAN.md#step-21-full-screen-writing) extends the shared editor's Focus mode with full-screen writing and tools on demand. Durable versions and restore in [Step 20](EXAM-PAPER-FREE-WRITING-PLAN.md#step-20-versions) still need separate storage and authorization.

**Status W5.1 (typography)** — Built 2026-12-21 as `b43e448` on `feat/najm-editor-ui`, after W4 (`7d20c91`). Not pushed, merged or published. Manifests unchanged.
- **Model:** `TextStyle.strike: true` and `script: 'sub' | 'super'`, a look of the words. Mathematics stays the editor's own (`x^2`), never this. Older documents are unchanged; an unknown `script` value is refused by `checkDocument`.
- **Commands:** `{ toggle: 'strike' | 'subscript' | 'superscript' }` (type `Toggle`) in text and table cells; under and over replace one another; on for all on a mixed selection, as bold; one undo step each.
- **Where:** Home › Police row 2 (ab, x₂, x²), the phone's Texte sheet, Ctrl+= and Ctrl+Shift+=, the keys dialog, and the browser's own format commands.
- **Drawn:** smaller and moved, not set on its own line: the line's height and page breaks are unchanged, on screen, in the preview and printed.
- **Paste and copy:** `<s>`, `<del>`, `<sub>`, `<sup>`, `line-through` and `vertical-align` read and written; a paste no longer warns they are lost.
- **Word:** `w:strike` and `w:dstrike` read (no longer a formatting notice) and written as `w:strike`; raised or lowered words (« 1er », « Mme ») keep their look. A raised or lowered number stays mathematics, as School's Word papers need: « H₂O » comes back with ₂.
- **Checks:** 246 unit tests (six new, and the 400 random Word round trips now include strikethrough); 109 browser checks (React 19 twice, React 18 once), the new one covering ribbon, keys, undo, line height, paste, keys dialog and the printed body; typecheck; API check (adds `Toggle`); playground check twice; E4–E8 exit checks; W0 check at 1366 × 768 and 1440 × 900.
- **Next:** W5.2, numeric spacing.

**Status W5.2 (numeric spacing)** — Built 2026-12-21 as `8487d20` on `feat/najm-editor-ui`, after the W4 review fixes (`cfc09f1`). Not pushed, merged or published. Manifests unchanged.
- **Representation:** `ParagraphLayout.lineSpacing` (type `LineSpacing`): `{ lines }` is Word's « Multiple » (1 = Word's single line, by hundredths, 0.5–5), `{ pt }` its « Exactly » (by twentieths of a point, 1–400). Drawn as CSS `lines × 1.15` (the existing Word-line factor) or `pt`. Precedence: `lineSpacing` over the `spacing` preset; setting either removes the other. Older documents (presets only) are unchanged and still valid.
- **UI:** Home › Paragraphe line-spacing menu: Automatique, Serré, Normal, Large, then Word's 1,0 · 1,15 · 1,5 · 2,0, the current value when it is none of these (« Exactement 18,5 pt »), and « Options d'interligne… ». The dialog (also Mise en page › Paragraphe and the phone's Paragraphe sheet) sets Avant/Après in points and the line height as preset, Multiple or Exactement; out-of-range values show « De 1 à 400 » and Appliquer stays disabled; one undo step. Dialog buttons now look disabled (Page setup's too).
- **Word:** read exactly, no longer rounded to a preset: single lines become `{ lines: 1 }` (were « Serré »), 1.5 becomes `{ lines: 1.5 }` (was « Normal »), Word 2013's 1.08 stays 1.08, « Exactly » becomes points; « At least » is kept as « exactly » with one `lineAtLeast` notice. The editor's own files still return their presets. Written with `w:lineRule="auto"` (lines × 240) or `exact` (pt × 20). Copy/paste carries `line-height`; Word clipboard percentages are read as Word lines.
- **Checks:** 252 unit tests (six new; the 400 random Word round trips now include `lineSpacing` in text and cells); 112 browser checks (React 19 twice, React 18 once), the new one covering the menu, the dialog and its refusals, undo, an older preset, cells, page count and paste; playground check twice, including a new one where the whole sample at 2,0 then exactly 20 pt gives the same page count in the editor, the preview and the PDF; E4–E8; W0 at both sizes; the reviewer's W4 (11/11) and W0–W3 (13/13) scripts; typecheck; API check (adds `LineSpacing`).
- **For School (E11):** imported Word papers will carry `lineSpacing` on their paragraphs instead of `spacing: 'compact'`; its adapter must accept the new field.
- **Next:** W5.3, paragraph aids.

**Status W5.3 (paragraph aids)** — Built 2026-12-21 as `5ffa369` on `feat/najm-editor-ui`, after W5.2 (`8487d20`). Not pushed, merged or published. Manifests unchanged.
- **Formatting marks:** Home › Paragraphe, Affichage › Afficher and Ctrl+Shift+8 (in the shortcuts list); `marks` prop for the initial state. ¶ at each paragraph end, · for spaces, ° no-break space, → tab, ↵ soft break, in text and cells. Drawn as zero-width CSS over empty or split spans: no character is added, so lines, pages, selection offsets, copies and printouts are unchanged (checked line by line on the six-page report, and in the printed HTML). The page measurer and print preview never draw them. Toggling keeps the caret.
- **Borders and shading, as the model supports them:** a paragraph box is a one-cell table, which is how School's Word import already reads boxed paragraphs. Home › Paragraphe › Encadrer (and the phone's Paragraphe sheet) puts the touched paragraphs in one, with their look; pressed inside one, it gives the words back. Trame de fond colours the box, or creates one of that colour. Command `{ type: 'frame', on, shade? }`, one undo step; refused where a paragraph has a page break or host annotations (a cell keeps neither). Soft breaks become paragraph breaks in the cell, as for any cell. Word round trip keeps the box and its colour. No new model field.
- **Not done:** tab stops and draggable ruler markers (the plan defers them until round-trip tests exist).
- **Checks:** 257 unit tests (five new for the box); 114 browser checks (React 19 twice, React 18 once), two new: marks (lines and pages unchanged, typing, Shift+Enter, copy, print, shortcut, caret kept) and box/shading/undo/unbox; playground check twice, including a new one (marks change no line or page and never print; a shaded box prints with its colour); E4–E7; E8 passed 2 of 3 reruns, failing only on the known invoice-page hydration warning; W0 at both sizes; the reviewer's W4 (11/11) and W0–W3 (13/13) scripts; typecheck; API check.
- **For School (E11):** none for the marks. A teacher's box arrives as a one-cell table with `borders: 'outside'`, the same shape the Word import already produces.
- **Next:** W5.4, styles.

**Status W5.4 (styles)** — Built 2026-12-21 as `854db07` on `feat/najm-editor-ui`, after W5.3 (`5ffa369`). Not pushed, merged or published. Manifests unchanged. Presets over the existing formatting: a document still stores no style names.
- **Choosing a style among others** (`{ preset, among }`, which the gallery now sends): on each paragraph, a format all its words share counts as the style's and is replaced. A format only some words have is the writer's own and stays, and the other words take the style's. An exact size and a size step count as one format. Of the paragraph's own fields, those the previous style set go, the new style's are set, and the writer's own (a centring) stay. Before, a style took away every format any offered style sets, from all the words: an italic book title vanished under « Titre » once a host offered « Consigne ». `{ preset }` alone is unchanged.
- **Enter:** at the end of a paragraph in a style, the new paragraph is in the style it names next (`NamedStyle.next`, type `ParagraphStyle`; default Normal), in text and table cells, as one undo step. Words typed there look like the paragraph's last words, as in Word, restyled where the style changes. In the middle of a heading, or at its start, both sides stay headings (before, the second part lost it). Shift+Enter is unchanged.
- **Playground:** « Sous-titre » names « Consigne » next.
- **Checks:** 264 unit tests (seven new in `styles.test.ts`, one updated for the heading rule); 115 browser checks (React 19 twice, React 18 once), one new (italic word kept, Enter into the next style, its undo, Enter after a title and in its middle); playground check twice, one new (Enter after Sous-titre types a Consigne in italics, after Titre Normal); E4–E8; W0 at both sizes; the reviewer's W4 (11/11) and W0–W3 (13/13) scripts; typecheck; API check (adds `ParagraphStyle`).
- **Named document styles, specified, not built.** Build them only when a host needs a style changed in one place for a whole document.
  - *Stored:* `EditorDocument.styles?: { [key]: { name, basedOn?, next?, paragraph?, words? } }` and `ParagraphLayout.style?: key`. An unknown key, a cycle or a `basedOn` chain deeper than nine is refused by `checkDocument`. A document that uses them says so by its schema version, so an older package refuses it instead of dropping the names.
  - *Inheritance:* document defaults (font, size), then Normal, then each `basedOn` in turn, then the style's own fields.
  - *Direct overrides:* paragraph fields, then runs, win over the style. Runs keep only what differs from the style. Changing a style changes every paragraph in it except where direct formatting says otherwise. Choosing a style follows the rule built above.
  - *Enter:* as built here; `next` defaults to the style itself for body styles and to Normal for headings, as in Word.
  - *Old papers:* nothing is migrated. A paper without `styles` reads as today: Normal paragraphs with direct formatting, `title: true` the heading. A named heading style sets `title` too, so navigation, pagination and Word export stay as they are. Word import keeps flattening styles into direct formatting unless the host turns names on; export writes each named style as a `w:style` with `w:basedOn` and `w:next`.
  - *For School:* « Sous-titre » and « Consigne » stay presets; it may give « Sous-titre » `next: 'instruction'`.
- **For School (E11):** with its own styles, choosing « Titre » now keeps a word the teacher put in italics.
- **Next:** W5.5, rulers.

**Status W5.5.1 (ruler alignment)** — Built 2026-12-21 as `f75307f` on `feat/najm-editor-ui`, after W5.4 (`854db07`). Not pushed, merged or published. Manifests unchanged.
- **The bug:** at 150 % the sheet was drawn 198 px off the ruler's margins (282 px with an Arabic interface, −224 px at 80 %), as the review measured. The scaled board was centred a second time, in the interface's direction. Now the zoomed wrapper is marked (`data-scaled`) and laid out left to right: the board starts where it starts and turns from there, while the board keeps the interface direction and the sheet the document's.
- **The ruler's look:** the tools' colours instead of the page's white (`--ne-ruler`, else `--ne-surface`, marks in `--ne-muted`), charcoal with the playground's charcoal theme, its edge drawn inside so it is exactly the sheet's width.
- **Checks:** a new browser check: the ruler's two margins are the sheet's within 1 px at 80, 100 and 150 %, at the start and scrolled 400 px, for English and Arabic interfaces on French and Arabic pages. It fails without the fix (−198.4 px, as the review measured). 116 browser checks (React 19 twice, React 18 once); 264 unit tests; playground check twice; E4–E8; W0 at both sizes; the reviewer's W4 (11/11) and W0–W3 (13/13) scripts; typecheck.
- **The reviewer's ruler script:** all nine origins at 0.0 px. Its width test adds 2 px for the ruler's old outside border, so it reports all nine as failures now that the edge is drawn inside. With that +2 removed (a copy, the original left as it is), 9/9 pass.
- **Next:** W5.5.2, the vertical ruler.

**Status W5.5.2 (vertical ruler)** — Built 2026-12-21 as `5c26210` on `feat/najm-editor-ui`, after W5.5.1 (`f75307f`). Not pushed, merged or published. Manifests unchanged.
- **What:** Affichage › Règle shows both rulers, as in Word. The vertical one is a column of its own at the interface's start (left, or right in Arabic), beside Navigation when it is open. It sits outside the scrolling pages, so it never covers the words, stays still when they scroll across, and Page width and One page leave room for it. Each sheet has its own scale from its top margin, a number each centimetre; the gap between sheets is empty. It follows the drawn sheets up and down, scrolled in the editor or with the web page. Tools' colours, as the horizontal one. Label `rulerHighSaid` in four languages.
- **Never:** in writing view, the print preview, PDF, Word or the printout. Showing or hiding it changes nothing in the document and keeps the caret.
- **Checks:** a new browser check: for English and Arabic interfaces, at 80, 100 and 150 % and scrolled 1,500 px down, every sheet's ruler within 1 px of the sheet, the first top margin ending where the words begin, the column touching the pages without covering them, still when scrolled across; level with the sheets when the web page scrolls; Page width without a horizontal scroll; gone when off and in writing view; document unchanged; caret kept. A new playground check: both rulers shown, the vertical one level with the sheet, neither in the preview nor the printed HTML. 264 unit tests; 117 browser checks (React 19 twice; React 18 once, before React 18 runs were dropped from per-step checks); playground check twice; E4–E8; W0 at both sizes; the reviewer's W4 (11/11) and W0–W3 (13/13) scripts; the ruler script (9/9, a copy without the +2 and measuring the horizontal ruler's margins only, since both rulers share `.ne-ruler-margin`); typecheck; API check.
- **Next:** W5.5.3, margins by dragging.

**Status W5.5.3 (margins by dragging)** — Built 2026-12-21 as `4edf427` on `feat/najm-editor-ui`, after W5.5.2 (`5c26210`). Not pushed, merged or published. Manifests unchanged. No new document field.
- **What:** the four margins are dragged at their edges, left and right on the horizontal ruler, top and bottom on any sheet of the vertical one. While dragging, a dotted guide crosses the pages and the size shows in centimetres (« Gauche 3,5 cm »). By millimetres, tenths with Alt. Never under 0 nor past a centimetre left to write in, as `checkDocument` requires. Escape gives it up. Let go, it is one `page` command and one undo step, as from Page setup, which stays the keyboard way. The left margin is the sheet's left whatever the language's direction. The caret and selection stay. No grips in a read-only editor.
- **Checks:** a new browser check: guide and size while dragging, the margin after letting go, one undo, Escape, both limits, the vertical ruler's bottom on the second sheet at 150 %, an Arabic page's right margin, the caret kept, no grips read-only. A new playground check: Gauche 3,5 cm, the sheets and the printed HTML at 35 mm, undone. A unit test: margins of 32.4, 180 and 0.1 mm round-trip through Word. 265 unit tests; 118 browser checks (React 19 twice); playground check twice; E4–E8; W0 at both sizes; the reviewer's W4 (11/11), W0–W3 (13/13) and ruler (9/9, the corrected copy) scripts; typecheck; API check.
- **Next:** W5.5.4, indent markers, on the model groundwork offered to a second session (`feat/najm-editor-indents`).

**Status — W5.5.4 model (indent lengths), merged 2026-12-22.** Built by a second session on `feat/najm-editor-indents` (`41b97ef`), reviewed and merged into `feat/najm-editor-ui` as `1d70b66`.

- **Model:** `ParagraphLayout` and `CellParagraphLayout` gain `indentStart`, `indentEnd` and `firstLine`, in points by twentieths (Word's twips), from -1584 to 1584, each on its side in the paragraph's direction; a negative `firstLine` is a hanging indent and moves a list's marker. `indentStart` is drawn over `indent`; a whole step (36 pt, Word's 1.27 cm, the old step exactly) is always said as `indent` (`paragraphIndents`, `indentFields`). Older papers are unchanged and valid.
- **Word:** `w:ind` is read exactly, no longer rounded to a step, and written back; copy and paste carry margins and `text-indent`.
- **For School's adapter:** imported papers may carry the three new fields.
- **Checks after the merge:** 277 unit tests; 119 browser checks twice on React 19; the playground check twice; E4–E8; W0 at both sizes; the reviewer's W4 (11/11), W0–W3 (13/13) and ruler (0 failures, corrected copy) scripts; typecheck; API check current.
- **Next:** W5.5.4 markers: first-line and hanging triangles, the square that moves both, and the end-indent triangle, on the horizontal ruler for the paragraph at the caret.

**Status — W5.5.4 indent markers, done 2026-12-22** (`527cfa7` on `feat/najm-editor-ui`).

- Word's four markers on the horizontal ruler for the paragraph at the caret: the first line's triangle, the hanging triangle (moves the other lines, the first line staying), the square (moves both) and the end's triangle, in the paragraph's own direction.
- Dragged as the margins: a dotted guide naming what moves in centimetres (« Retrait de première ligne 1,0 cm »), by millimetres or tenths with Alt, Escape gives it up, never past the sheet nor with less than a centimetre to write. One format change, one step to undo, on every paragraph selected, each keeping what the marker does not move.
- The margin's edge is taken between the top and bottom markers (7–11 px), as in Word; the margin checks now take it there.
- None in a table's cell, over several blocks, in writing view or read only. Indent fields in the Paragraph dialog (the keyboard way) are not built yet.
- **Checks:** 285 unit tests (7 for the drag arithmetic, 1 Word round trip of dragged indents); 120 browser checks twice on React 19; the playground check twice, with a new printing check; E4–E8; W0 at both sizes; the reviewer's W4 (11/11), W0–W3 (13/13) and ruler (0 failures) scripts; typecheck; API check current.
- **Next:** W5.5.5 tab stops, begun in a second worktree (`feat/najm-editor-tabs`): the `tabs` field and `w:tabs` round trip first, then their layout, then the ruler's selector.

**Status — W5.5.5 model (tab stops kept), done 2026-12-22** (`3cd9162` on `feat/najm-editor-tabs`, merged into `feat/najm-editor-ui` as the commit after `527cfa7`).

- `ParagraphLayout` and `CellParagraphLayout` gain `tabs`: Word's stops in order, `{ at, kind, leader? }`, `at` in points by twentieths from the writing room's start in the paragraph's direction (-1584 to 1584), `kind` start / center / end / decimal / bar, `leader` dot / hyphen / underscore / middleDot, 64 at most. Set by `{ paragraph: { tabs } }`, one undo step; clearing a paragraph's look takes them.
- Word: `w:tabs` read with the style's stops added and `clear` ones taken away, « left » / « right » a paragraph's start and end in either direction, a list's own stop left out; written back before `w:bidi`. Random round trips include them.
- Not yet drawn at their places; the `tabs` notice now says they are kept but not yet drawn.
- **For School's adapter:** imported papers may carry `tabs`.
- **Checks:** 290 unit tests after the merge (5 new for tabs); 119 browser checks once on React 19 in the tabs worktree; typecheck; API check current.
- **Next:** tab layout — each tab drawn to its stop (start, centre, end, decimal; bar drawn as a line; leaders), the same on screen, in measuring and in print; then the ruler's selector and stops.

**Status — W5.5.5 tab layout, done (`3e0ecc6`, released in 0.3.0).**
- **Each tab is drawn to its stop, as Word lays it.** What follows a tab starts at the stop, centres on it or ends on it; with a decimal stop, its decimal point or comma sits on the stop (with none, it ends on the stop). Past the paragraph's own stops come Word's default stops every 1.27 cm, and a hanging indent counts as a stop. A stop past the line's end stops at the line's end.
- **It counts in the paragraph's direction,** from the start of the writing area, at any zoom, in table cells as on the page. Leaders (dots, hyphens, a line, middle dots) and bar lines are drawn.
- **It is laid out again** on every draw, when a font arrives, and before pages are counted. So the editor, the preview, the printout and the PDF agree.
- **The Word import's `tabs` notice is no longer raised.** Its kind stays, for hosts that name it.
- **Checks:**
  - 293 unit tests;
  - 121 browser checks, twice on React 19, with a new check measuring each stop at 100 % and 150 % and in what is printed;
  - the playground check twice, with a new Word form of dotted answer lines and marks lined up on their comma, counted the same in the editor, the preview and the PDF;
  - the E4–E8 checks and W0 at both screen sizes;
  - the reviewer's three scripts.
- **Next:** the ruler's tab-stop selector, with stops placed, moved and removed on the ruler; indent fields in the Paragraph dialog.

**Status — W5.5.5 tab stops on the ruler, built 2026-12-23** (`bf48a35` on `feat/najm-editor-ui`; no new document field).
- **Selector:** a button where the two rulers meet goes through left, centred, right, decimal and bar.
- **Ruler:** a press places a stop, dragging moves it, letting go off the ruler removes it. The place is said in centimetres, by millimetres or tenths with Alt; Escape gives it up. Each change is one undo step.
- **Several paragraphs** of one text: the change is made on each, and each keeps its other stops. A stop only some have is drawn faint. An Arabic line counts from its right.
- **Command:** `{ tabStop: { from?, to? } }`, a new `TextCommand`.
- **Tab key:** it now types a tab in a text, where it left the editor before. Over several paragraphs it indents them. Shift+Tab leaves the text.
- **Not covered:** no markers in a table's cell or over several blocks, as for the indents. No Tabs dialog, so stops and leaders have no keyboard route.
- **Checks:** 300 unit tests (one, `objects.test.ts:259`, passes the 5 s default limit on this machine, before this change too; all pass with `--timeout 20000`); 124 browser checks on React 19; the three ruler checks of the playground, the new one printing included; typecheck. Not run: the rest of the playground check, E4–E8, W0, the reviewer's scripts, and opening a file in Word itself.
- **Next:** indent fields in the Paragraph dialog, then a release.

**Status — numeric paragraph settings, built 2026-12-23** (uncommitted on `feat/najm-editor-ui`, after `bf48a35`; no new document field).

- The paragraph dialog takes left and right indents in centimetres, and a first line or hanging indent by any length, beside the spacing before and after (points) and the line height. Left is said as Word says it: where the line furthest out begins.
- Of several paragraphs, a field they do not share is empty and only what is typed is changed. Before, the dialog gave all of them the first one's spacing.
- The preview is in the dialog, as in Word: the paragraph's own words, drawn as on the page. The document changes on Apply, in one step to undo.
- Refused, with the limits said: past the sheet's edge, or less than a centimetre left to write (the ruler's rule). In a cell, its own width counts.
- Command: `{ paragraph, indents: { outer?, firstLine? } }`. Opened by « Options de paragraphe… » (Mise en page, and the phone's paragraph tools) and « Options d'interligne… ».
- Still without a dialog: tab stops and their leaders.
- **Checks:** 303 unit tests (`--timeout 20000`), 125 browser checks on React 19, the whole playground check (23), typecheck; French and Arabic indents through our own Word export and import. Not run: E4–E8, W0, the reviewer's scripts, React 18, and opening a file in Word itself.

**W5 review fixes (24 December 2026).** The local `feat/najm-editor-ui` worktree includes the 0.4.1 host formatting changes and the following fixes. School will get the W5 changes when a new version is published and pinned.

- In a French document, switching to Arabic switches the ruler scale and tab selector to the right. Dragging a shared tab preserves each paragraph's alignment and leader. Tab indents text selected across blocks in one undo step.
- The paragraph dialog accepts Arabic and Eastern Arabic digits and the Arabic decimal separator. It checks each paragraph independently, including the available writing width inside each selected cell after padding and borders.
- The editor passed 304 unit tests and all 128 React 19 browser checks. The autosave check now reads the immediate status in the same browser call that changes the text, before the save timer can run.

**School E11 review (24 December 2026).** A long question instruction now wraps to keep its points inside the paper during editing. School passed 1,140 exam unit tests and 92 browser checks on the published 0.4.1 package. Three browser checks passed on separate retries after the machine suspended. Both projects passed build, lint and type checking. No live Word session or physical printer was used.

## W6 · Insertion

**W6.1 published and in School.** Version 0.5.1 adds endpoint handles, corner grips, rotation and positioning within the document flow. School's existing **Question → Forme** tool still adds measured geometry to an exercise.

- **Insertion → Illustrations** groups Images, Formes and Zone de texte. The gallery contains 39 choices in seven categories. It shows recently used shapes for the current editor session and offers a drawing lock.
- Click the page to insert or drag to size. Use **Insérer au curseur** to insert at the caret. Select the drawing to move, align, resize or wrap it. Double-click or use **Format de la forme** to edit text, fill, outline, opacity and rotation.
- The editor places drawings in document flow. It stores editable settings and pixels in one PNG. The existing School adapter kept those bytes through a synthetic JSON save and reopen. The editor's own DOCX round trip preserved editing. Word receives a picture. A third-party image conversion can remove the editable settings.
- Checks passed for the package build, type checks, API snapshot, 306 unit tests, 131 browser checks on React 19, three drawing checks on React 18 and four clean-install checks. The browser checks cover the French ribbon, Arabic phone layout, keyboard insertion, repeated drawing, undo, print output and DOCX exchange.
- Overlapping layers and exporting arbitrary native Word drawing objects remain separate work.

## W7 · Word papers in School

Implemented in School on 26 December 2026. The same import dialog serves exams and assessments.

| Step | Behaviour to check |
| --- | --- |
| W7.1 | Import CE2 mathematics. The diagonal, label and question 6 print together on page two. Unsupported drawings still get a warning. |
| W7.2 | Import a rectangle exported by Najm. Save, reload and select it. The rotation grip appears. An uncropped drawing retains its validated editing data. |
| W7.3 | Import 6ème and CM2 science. The Arabic name and score row starts with its exercise. The importer honours Word's cached page starts at identification rows alone: exercises and prose flow, in Word's own sizes. |
| W7.4 | On a blank paper or when replacing a paper, choose the school header or the Word letterhead. The Word version becomes editable first-page content. It does not repeat. Undo restores the previous header and body together. |
| W7.5 | Run the checks below. The browser script prints the pupil copies as PDFs in the output directory and checks page contents, controls, reload and undo. |

```sh
bun test ./apps/dashboard/tests/features/Exams/wordDrawing.test.ts
bun apps/dashboard/scripts/test-exam-word-files.mjs "<private inputs>" "<PDF output>"
```

Keep the original files outside the repository. The script expects `ce2.docx`, `6eme.docx`, `cm2.docx` and `ar.docx`. Add `control.docx` for the exported rectangle. Compare the output to the matching Word PDFs for spacing and fonts. The Arabic education sample fits on one page in School and two pages in Word.

## W8 · Shared Word conversion

The first shared operations are in place. School passes individual straight connectors through `najm-editor/docx` and uses the same `redrawPicture` as Teacher Files. The exam reader still owns scoring, question recognition, answer areas and the placement of tables and labels. Move another part of the reader only after comparing both paths on these files. Keep the School-specific data, import warnings and single undo step intact.

## Package boundaries

Keep one `najm-editor` package. `najm-editor` owns the portable model and commands. `najm-editor/react` owns rendering, focus, selection and the optional writing UI. `najm-editor/docx` owns offline Word exchange. `najm-editor/styles.css` stays scoped and explicitly imported. No extra provider, editor framework, School dependency or mandatory Next runtime is needed.

The host owns the title, file actions, saving, authorization, branding, locale and optional controls. A letter or invoice must work without exam language, publishing actions or scores. Keep the existing toolbar override and registered extensions. Add only the public customization points needed for real host commands. Maintain a single source of selection, command availability and undo. Keep the shared document and the saved School paper connected by an adapter.

## E0. Protect the current editor

The [School baseline](../../apps/dashboard/tests/features/Exams/baseline/README.md) is recorded for six synthetic papers, each as both an exam and an assessment. The owner still needs to compare a bilingual pupil copy and answer key printed with the school fonts. The [archived implementation record](../archive/plans/REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md) preserves the original E0–E9 extraction, tests, release history and compatibility decisions. Completed work stays there.

## E9.7. A flush when saving turns off, and the print check

The 0.2.2 candidate at `50b05e6` passed both targeted Playwright checks. Typing after autosave is disabled stays local until another explicit save. The print check reads the printed body so a port number cannot look like an answer. The [candidate record](../archive/plans/REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md#e97-a-flush-when-saving-turns-off-and-the-print-check) includes the archive digest and installation results. Publication and School adoption remain separate decisions.

## E10. Release and pin one version

### Najm release

**E10a · 0.2.2 fixes.** Use the tested release artifact from the [candidate record](../archive/plans/REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md#e97-a-flush-when-saving-turns-off-and-the-print-check). Keep package and document-format versions separate.

1. Confirm the candidate includes the E9.7 fixes and passes the tests below. Record the commit, archive digest, public API, supported formats, older-document checks and any remaining playground or CI failures. Rebuild and repeat the installation tests if the archive changes.
2. Publication requires the owner's release decision. Use Najm's `scripts/publish-package.ts` with `--publish-tarball` on the tested artifact and `--verify-published` to check the published version. Preserve the previous compatible build and its recovery instructions.

**Later UI release.** The proposed 0.3.0 version is a planning target. Leave manifests unchanged until the owner approves the version. Repeat the release and installation checks on the new archive from the [UI worktree](#where-to-work).

**Status — 0.3.0, published (2026-12-22, approved by the owner).**
- **What it holds:** W0–W5, with tab layout, from Najm commit `182c12c` (`chore(editor): release 0.3.0`). That commit merges the 0.2.2 release into `feat/najm-editor-ui`, and master was moved forward to it.
- **Archive:** sha256 `670f3845…af4e30`, integrity `sha512-h2LaZQQw…gY8CQQ==`.
- **Checks:** the pack's tests and API check passed. So did the four clean-install checks (archive contents, a Bun/Node script, React 19.2.4 and React 18.2.0 apps), and the whole browser suite on React 18.2.0 (121 of 121). `--verify-published 0.3.0` passed.
- **Versions:** 0.2.2 is deprecated.

**Status — 0.4.0, published (2026-12-22, approved by the owner).**
- **What it holds:** a host's mark of a paragraph (`paragraphMark`), from Najm commit `275916e` (`chore(editor): release 0.4.0`) on `feat/najm-editor-ui`. Nothing new in the document format.
- **Archive:** sha256 `95550b76…8abfe`; the registry's integrity `sha512-VeXo5cPc…0zer7w==` is the archive's.
- **Checks:** the pack's tests and API check, the four clean-install checks, and the whole browser suite (122 of 122) on React 19.2.4 and on 18.2.0.
- **Versions:** `latest` is 0.4.0. The commits are local: not pushed, and Najm's master is still at 0.3.0.

### School adapter

**E10b · Run alongside W0.** Once 0.2.2 is published and verified, pin that exact version in the [root](../../package.json) and [dashboard](../../apps/dashboard/package.json) dependencies. Use `"$najm-editor"` for the root override. Run `bun install`, review `bun.lock` and [the pin checks](../../scripts/tests/najm-pins.test.mjs), then verify a frozen install in CI. No local links, copied package code or tarballs in School. Keep `@sms/contracts` independent.

Start with the math fixtures and [writingMath.ts](../../apps/dashboard/src/features/Exams/paper/config/writingMath.ts). Compare tokens and offsets before redirecting callers. Build `apps/dashboard/src/features/Exams/paper/adapter/` against the installed types. Keep the [version 1 paper](../../packages/contracts/src/examPaper.ts) authoritative. Use [paperUnits](../../apps/dashboard/src/features/Exams/paper/config/paperSpan.ts) and the existing gap order.

| Proposed operation | Contract |
| --- | --- |
| `toDocument(paper)` | Project text, tables and pictures as ordinary blocks. Register `school.part`, `school.question`, `school.answerArea` and the `school.points` annotation. Keep header, reading text, answer data and metadata in School. |
| `applyDocumentChange(paper, change)` | Verify base revision and owner. Rebuild affected gaps and validate before committing. Preserve IDs, unknown fields and missing optional fields. A move keeps IDs. A copy gets new IDs and remapped choices, children and assets. |
| `toOutput(paper, audience)` | Project only the requested, authorized audience before rendering, copy, print or export. Exclude private answers from pupil text, clipboard formats, embedded media, Word metadata and hidden extension data. |

Moving a paragraph from before Q1 in part A to the end of A changes `beforeQuestionId` to `null` and keeps `partId`. Removing Q1 attaches its preceding gap to the next question in A or the end of A. Move grouped sub-questions together. Cover these cases with [mapping fixtures](../../apps/dashboard/tests/features/Exams/baseline/README.md#the-mapping-to-najm-editor).

**Check E10.** Opening and closing every fixture triggers zero saves. The reconstructed paper keeps its IDs, metadata, marks and omissions. Edited papers pass the paper and question-bank validators. The previous editor reopens them.

**Status — E10a, done (2026-12-22).** `najm-editor@0.2.2` is published from Najm commit `a1155a4` (`chore(editor): release 0.2.2`, master fast-forwarded to it). The archive's sha256 is `daf1cdbf…b6477179`. The four clean-install checks passed (archive contents, a Bun/Node script, React 19.2.4 and React 18.2.0 apps), and `--verify-published 0.2.2` passed. `latest` is 0.2.2; 0.1.0, 0.2.0 and 0.2.1 are deprecated. Nothing is pushed.

**Status — E10b, adapter built (committed as `4f7b7fe3`, the review's fixes of 2026-12-22 after it).**
- **Pin:** `najm-editor` is `0.4.0` in the root and dashboard manifests (first `0.2.2`, then `0.3.0`), with `"$najm-editor"` as the root override. `bun.lock`'s integrity matches the registry, a frozen install changes nothing, and the pin checks and `test:boundaries` pass. A frozen install in CI is still to be seen.
- **[adapter/](../../apps/dashboard/src/features/Exams/paper/adapter/):**
  - `schoolHost` registers `school.part`, `school.question` and `school.answerArea`, plus the `school.points` annotation. A part or question block holds its id alone; a copy gets a new id and names its original as `from`. A part's title keeps with what follows.
  - `toDocument` gives exactly the six recorded mapping documents, and the installed editor accepts each.
  - `applyDocumentChange({ owner, paper }, { document, from: { owner, paper } })` refuses a change made from another exam's or assessment's paper (`owner`), from another state of this one (`stale`), an invalid document, a broken structure, and a paper or page outside School's limits. A document that changed nothing gives the paper itself, so opening and closing saves nothing. Untouched parts, questions, writing blocks and unknown fields are the paper's own objects. A copied part or question is the paper's copy (`copyQuestion`), with new choice ids and its key remapped. A head question moved alone takes its sub-questions along; a head deleted leaves its first sub-question heading the others.
  - `toOutput(paper, audience, { canSeeKey })` refuses the key to a caller not allowed it. For pupils it takes away the answers their copy never draws: the correct choice, true or false, the expected answer and the key's figure. Blanks, sentence order and pairs stay, since the pupil copy draws from them, and the renderer hides them as today.
- **After the review of 2026-12-22:**
  - **Stale changes.** A question's words, marks and answers are not in the document. When School changes them after the editor took the paper, a change that takes that question or part away is refused; any other change goes through and keeps the new words.
  - **What the server refuses is refused first.** Margins go to the tenth of a millimetre and running lines to 120 letters, by one rule in `@sms/contracts` that the server's DTO uses too (`paperMarginFits`, `paperRunningLineFits`). Pictures too heavy or too many are refused, and a writing block's id the server would not take is given anew.
  - **Nothing dropped in silence.** Another language, or a font or size for the whole document, is refused by name: the paper sets its own. E11.3's Word import must set them aside, or map them, before it replaces a document.
  - **Ids** holding a point or a colon open. School makes letters and digits only; an id in another alphabet still does not open, and such a paper stays in the present editor.
- **Tests** (in `tests/features/Exams/adapter/`):
  - the maths tokens equal School's;
  - the 6 mapping documents;
  - the 11 recorded changes, each made with the editor's own commands (move, delete, copy and paste);
  - zero saves for every fixture;
  - no answer in the document, in a copy of all of it, or in the pupils' paper;
  - every refusal, and kept objects.
- **One difference from the recorded changes, deliberate and written into the test:** when a question is deleted or moved from between two texts (changes 3 and 5), najm-editor joins the two texts it leaves side by side, as it does after any block it takes away. School's old editor joined them only after a writing block left (change 1). The words, their order and their marks are the same; the second text's id (`m-between`) goes. The order of the paper's writing list across gaps is compared by place, since it means nothing outside a gap.
- **The server saves what the adapter gives** (uncommitted). The adapter's tests record every paper they produce, the eleven recorded changes and one with all of 0.3.0's new fields, in `tests/features/Exams/adapter/expected/edited.json`, new ids named `new-1`, `new-2`. `UPDATE_BASELINE=1` records again. `packages/server/tests/exams/EditedPapers.test.ts`, in `test:exams`, reads that file as data and runs each paper through the server's `saveExamPaperDto`; it also refuses one past the limits, so the check is real.
- **The question bank keeps what they give** (uncommitted). The same file records, for each paper, what the bank's dialogs would send: each part whole (`wholeExercise`) and reused (`reuseContent`), its writing of no part as a selection, and the paper as a template (`paperTemplate`). The server test runs all 71 through `saveBankQuestionDto`.
- **The previous editor reopens them** (uncommitted, `adapter/reopened.test.ts`): `normalizePaper` gives each back unchanged, the paper preview draws it for pupils and the key with every word of its writing, and its Word copies and their read-back are made.
- **School's paper keeps what 0.3.0 writes** (decided: extend). Uncommitted:
  - **Contracts and server:** `WritingLayout` holds `lineSpacing` (a Word multiple, 0.5–5, or exact points, 1–400), `indentStart`, `indentEnd` and `firstLine` (points, ±1584 by twentieths) and `tabs` (at most 64, in order). `WritingStyle` holds `strike` and `script`. The server's paper DTO takes the same ranges, in texts and in cells, and refuses anything past them (`ExamPaperWriting.test.ts`).
  - **Drawing:** School's renderer draws them, in texts and cells (`writingLayout.ts`). Tabs still go to the usual stops: drawing them at their own stops is najm-editor's renderer, from E11.
  - **Buttons:** the indent buttons step from an exact indent to the next whole step and give the exact one up; a spacing from the list gives up an exact one; Clear formatting takes them all.
  - **Word:** the export writes tab stops, exact indents, first-line and hanging indents (never over a list's own number), exact and multiple line spacing, struck, raised and lowered words. School's Word import keeps struck words now, and no longer says they are lost; raised and lowered ones stay characters, as before.
  - **Copying** to another program writes them too.
  - **The adapter** takes them, and refuses only where School stays narrower than the editor, naming the value: a size outside 6–72 points, a font the paper does not offer, room before or after over 72 points.
- **Still open:** the wiring. Nothing in the app calls the adapter yet; that is E11.

## E11. Switch School to the shared editor

Before the switch, repeat E10b with the published version containing W0–W4. Confirm both the adapter and the teacher UI pass against that same pin.

1. **Preview first.** Compare both renderers offline on the six fixtures, for exams and assessments, pupil and key. Use [PAPER_OWNERS](../../apps/dashboard/src/features/Exams/paper/config/paperOwner.ts) for endpoints and permissions. Preserve the existing route and provider. Keep School text in `packages/contracts/src/locales/`.
2. **One live editor.** Keep `useExamPaperEditor.ts` and `paperUndoStore.ts` in charge of School persistence and history. Bind the editor's `documentId` to a stable owner-scoped identity and connect the host history interface. Never mount a second saver or independent undo stack for the same change. In standalone examples using `useAutosave`, use a document-scoped `key`, display its `draft` on reopen, and surface failures and retry.
3. **Teacher actions.** Reuse the [existing insertion choices](editor-ui/school-insert.png), Plan, Corrigé, `writtenExercises.ts`, `writingQuestion.ts`, `paperReuse.ts`, question bank and templates. Keep guided questions optional. Converting selected text, inserting a question into styled text or reusing an exercise is one undo step. Preserve formatting on both sides. Keep local Word import independent of AI.
4. **Rollout.** Choose the implementation once when opening a paper. Start with test drafts. Verify published and read-only paths for both owners, then enable the new view for teachers. Stop on lost or duplicated content, wrong marks, wrong-owner writes, leaked answers or missing printed material. Preserve pending edits, recover safely and rehearse reopening with the prior build. Remove the fallback and duplicate components only after both workflows pass.

**Status, step 1 (preview first), 2026-12-22.**

- **The header and the reading text are blocks of the document.** `school.header` and `school.text` stand first, hold nothing (the paper keeps their words), and can be neither deleted, written over nor copied (`removable`, `place`); `applyDocumentChange` refuses a document where they moved (`structure`). The recorded mapping gained these two blocks only; the eleven recorded changes give the same papers.
- **School's blocks are drawn by the paper's own renderer.** `PaperBlock` (PaperPreview) draws one block alone; `schoolExtensions` (adapter) gives najm-editor a view for each School block, reading the paper from `SchoolBlocks`; `schoolPageStyle` gives the editor the paper's font, size (language × text size) and line height. `PAPER_BLOCK_CSS` carries the paper's look into the editor: no editor gap under a School block, a part at a sheet's top without its room above, tables at 10.5 pt with 9 mm rows. `schoolHost.firstPageHeader` is false.
- **Compared** by `bun apps/dashboard/scripts/compare-exam-renderers.mjs` against E0's recorded sheets (an exam and an assessment draw the same), pupil and key:
  | Paper | Content | Place |
  | --- | --- | --- |
  | old, letters | same | same (0.6 mm) |
  | table | same | same |
  | mixed, published | same | text beside a picture measures to its words, not the picture's foot; what follows stands 1 mm higher |
  | bilingual | same | its table fits page 1's foot (0.3 mm to spare); the paper's renderer sent it to page 2 |
- **Paragraph points** (« (2p) », « (2 ن) ») are drawn since `najm-editor@0.4.0`: `schoolParagraphMark` (adapter, tested) gives `paragraphMark` School's words, in the part's language, none where a continuous assessment hides its points. With it, all six papers, pupil and key, have the same content as the paper's renderer (2026-12-22).
- **The bilingual table stays on page 1** (decided by the owner, 2026-12-22): nothing is lost and the pages are as many. With 0.3 mm to spare, another font may still send it to page 2, as today.
- **One print is one copy.** `schoolPages(output, labels, emblems)` (adapter) makes all that draws a copy from one `toOutput`: its document, its blocks, its marks and its look. najm-editor keeps them together from the moment a print is asked. `scripts/test-exam-print.mjs` asks for the pupils' copy and for the key, at once and from the preview, and chooses the other copy meanwhile: what is printed is what was asked, word for word, with no answer on a pupil's. With blocks that read the page's paper instead, it fails: the pupils' copy printed the answers.
- **For step 2:** `SchoolBlocks` and `schoolExtensions` are for the editor a teacher writes in only. Turn its own print off (`permissions={{ print: false }}`) and print from `schoolPages`: `print({ document })` changes the document, not what draws its blocks.

**Status, step 2 (one live editor), 2026-12-22.** Built and tested on its own page; no route opens it.

- **`PaperDocument`** (components) is a paper in najm-editor, for either owner. It takes School's `useExamPaperEditor` and saves nothing itself: `usePaperDocument` (adapter) makes each change of the editor's one change there, typing that goes on one step (`typingId`), and the editor's undo and redo are School's. `documentId` is the owner (`exams:<id>`, `assessments:<id>`).
- **The caret stays.** The document on the sheet is the editor's own while the paper says the same (`documentKept`), so an empty paragraph just begun is not lost; an undo or a question changed by School brings the paper's.
- **What the paper cannot hold is refused and said** (`examPaper.editorRefused`), and changes nothing.
- **It opens where writing begins,** after the header and the reading text. The places before them, where School takes nothing, are hidden.
- **Pictures** are made lighter as in School's editor, and their width is a whole one the server takes.
- **Printing** is `PaperDocumentHandle.print('pupil' | 'key')`, from `schoolPages`; the editor's own print is off. A reader without the key's permission gets no answer in the page and cannot print it.
- **Tested** by `bun apps/dashboard/scripts/test-exam-live.mjs`: undo steps, slow and failed saves, A → B → A, a change by School while writing, copied and deleted questions, pictures, refusals, Arabic, reading and both prints.
- **For step 3:** a document-wide language or font is refused (`format`), so whatever sets them has to do it on the paper, as School's Word import does.

**Status, step 3 (teacher actions), first slice, 2026-12-22: the question panels.** Built and tested on its own page; no route opens it.

- **One builder, either sheet.** `ExamPaperBuilder` takes `view`: `paper` (the default, all a route opens) or `document` (`DocumentPanel` over `PaperDocument`, loaded on demand). Panels, dialogs, undo and saving are the same ones.
- **Connected:** the question form beside the paper (from the foot on a phone); typing in a question, a figure, a table and a problem where they stand (`PaperBlock`'s `live`); a question, sub-question, part, reading text or answer lines put where the teacher is; the Question tab (edit, up, down, duplicate, picture, shape, bank, delete); Plan, Corrigé, the checks, publishing, both prints.
- **Places** are translated by `adapter/places.ts` (tested): the editor's selection is School's place for an insertion, and back.
- **What a School block needs in najm-editor:** no `data-cell` of its own (question tables use `data-table-cell`), no other `data-block` name than the document's while it is written (answer areas), and `contentEditable={false}` around what takes its own keys and presses (the figure). A later Najm release should ignore a host block's inside by itself.
- **Tested** by `bun apps/dashboard/scripts/test-exam-document.mjs`. Templates, Word exports, and the picture and shape tools are wired but have no check there yet.
- **Imports (second slice, 2026-12-22):** Fichier opens the builder's own import (Word alone, or every kind of file where the account may use the AI), and Insertion › Reconnaître les exercices reads the writing. They change the paper itself, as one step, so nothing passes through najm-editor's own Word reader or its document-wide refusals. The same file gives the same paper on both sheets (`test-exam-document.mjs`, French on a computer, Arabic on a phone); the AI's answer is stood in for there.
- **The page's border** is `schoolPageFrame` (`decoratePage`), on the sheet, in the preview and on paper. The comparison missed it until this slice: it now fails on a sheet without one.
- **What is selected (third slice, 2026-12-22):** Accueil › Convertir turns words into a question, Accueil › Garder keeps what is selected for another paper. `spanOf` (`adapter/places.ts`) gives a selection over several blocks as School's own span, so what is kept follows the builder's rule (`spanKept`): a table from any of its cells, a question from the one chosen, nothing of the header.
- **`PaperDocumentHandle` reads the document on the sheet,** not the paper's alone: an emptied paragraph, which the paper does not keep, is still where the next insertion goes.
- **On a phone** both are under Insérer: najm-editor 0.4.0 shows no Home tools of a host's in its foot (`Dock`'s More sheet). A later Najm release should, and `FOOT_PX` then goes.
- **Equations and answer lines (fourth slice, 2026-12-22):** Insertion › Équation (Alt+=), or two clicks on a drawn one, opens School's `EquationDialog` in the writing or a table's cell (`writingPlaceOf`). Answer lines chosen have their own tab: lines, ruling, kept together, moved with their instruction, writing after, removed; `+`, `-`, Alt+↑/↓ and Enter as in the builder, and the lower edge is pulled for more. Each is one step.
- **Copy, cut and paste of parts and questions (2026-12-23):** the document names them by id alone, so a question cut was lost and one changed since came back changed. `sheetClipboard.ts` keeps them as they were when copied, with the current editor's own copy (`spanClipboard.ts`): in this paper, another one or another tab, one step each. Answers stay in the page's memory; the clipboard is given a question's instruction alone. The ribbon's Coller reads the clipboard without a paste event, so `applyDocumentChange` also takes the last copy (`copied.ts`): it does not reach another tab.

**Status, step 4 (rollout), begun 2026-12-23.** The owner chose to open it now: no real exam is written yet. Not deployed.

- **The default.** Both paper pages take `paperViewOf` (ExamPaperBuilder): `document`, or the builder's own sheets with `?editor=old`, kept to compare until they are removed.
- **The look of [the proposed screen](editor-ui/proposed-light.png):** the app's own colours for the tools in both themes, the ruler shown at first, Sous-titre and Consigne as styles, Imprimer beside Publier, and Question, Points, Corrigé and Plan on Accueil (on a phone, Corrigé and Plan stay on the top line). The title gives way at its end.
- **Points** opens `PointsDialog`: a written instruction's points, set, changed or taken away in one step; « (2 pts) » typed in its words becomes its points.
- **Spelling** is Révision › Vérifier l'orthographe, or F7.
- **Narrower than about 1,525 px** Presse-papiers, Édition, then Styles fold to menus.
- **Not as proposed yet:** Concentration and the page views are under Affichage, not in the status bar: najm-editor 0.4.0 gives a host no command for its focus mode.

**E11 follow-up, 23 December 2026**

- **E11.5 · Select All.** A blank paper takes the first keystroke on desktop. Ctrl+A or Cmd+A in the document body selects the editable blocks. Delete and Backspace leave the header and reading passage in place. Undo restores the body in one step. A cell or a question field keeps its own text selection.
- **E11.6 · Find and replace.** Ctrl+F, Ctrl+H, F3, the ribbon and the phone menu use School's paper search. It covers questions, part titles, the reading passage, free writing and cells. The answer key has a separate search scope. A reader can search but cannot replace. With `najm-editor@0.4.0`, School identifies the built-in ribbon and phone buttons by their keyboard shortcuts. Retest these controls on a package upgrade.
- **E11.7 · Published papers and readers.** Playwright opens synthetic published exams and assessments in the builder. A writer's change goes to the matching owner's endpoint. A reader can search and print without sending a write. Ctrl+P prints the pupils' copy even during a search of the answer key.
- **E11.8 · Rollback and print.** The same saved draft reopens through `?editor=old` for each owner. Touch emulation covers finding words and printing. The PDF test checks A4 dimensions, text at both ends of the paper and private answers in the key only.
- **Before deployment**, repeat the published and read-only checks with real accounts in the running app. Test a physical phone and compare a printed pupil copy and key. The browser tests use simulated endpoints and a PDF printer.

### Regression matrix

| Test | Expected result |
| --- | --- |
| Desktop, tablet and phone | Check 1440 × 900, 1366 × 768, 1024 × 820, 768 × 820, 412 × 915 and 360 × 800. Test light and dark, French and Arabic, long labels, 200% browser zoom and keyboard-only access. No clipped commands, body overflow or focus traps. |
| Editing | New and reopened drafts, composition, Ctrl+B/I/U, mixed selections, lists, bilingual cells, merged tables, drag, crop, resize, cross-page selection and cancelled paste retain content and undo boundaries. |
| Session safety | Slow and failed saves, disabled saving, manual flush, A → B → A, undo before leaving, stale handles and late extensions. Check the saved bytes, owning ID and visible save state. |
| Word and output | Verify equations, numbering, nested tables, positioned images, repeat headers, unsupported files and loss notices. Test French and Arabic in real Word. Compare both audiences and verify cancel never changes the draft. |
| School | Test sub-questions, private answer markers, partial recognition, totals, read-only access, publication and rollback. Compare opening, typing, selection and conversion timings against E0 before removing the old implementation. |

### Najm checks

Run from the Najm workspace. Use Playwright on the new writing view and retain `/editor`, `/editor/documents` and `/editor/invoice` as independent examples. Record geometry and focus assertions as well as screenshots. Check the built package on React 18 and 19 and the portable entry in Bun and Node.

```sh
bun run --cwd packages/najm-editor typecheck
bun run --cwd packages/najm-editor build
bun run --cwd packages/najm-editor test
bun run --cwd packages/najm-editor test:browser
bun run api:check
bun run --cwd packages/najm-editor test:consumers --tarball "path/to/tested-archive.tgz"
```

### School checks

Start with the relevant browser fixture. Before E11 repeat the [full regression commands](../archive/plans/REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md#school-checks), including the server, contracts, boundaries, translations, types, lint and production build. The UI captures use synthetic data and substitute fonts.

```sh
bun test ./apps/dashboard/tests/features/Exams/baseline
bun apps/dashboard/scripts/test-exam-baseline.mjs
bun apps/dashboard/scripts/test-exam-ribbon.mjs
bun apps/dashboard/scripts/test-exam-writing-focus.mjs
bun apps/dashboard/scripts/test-exam-document.mjs E11
bun apps/dashboard/scripts/test-exam-document.mjs
bun apps/dashboard/scripts/test-exam-live.mjs
bun apps/dashboard/scripts/test-exam-find.mjs
```

**Teacher walkthrough.** Open a familiar Word paper, edit a heading and a calculation, paste Arabic, add answer lines, move a table, undo, save and reopen. Switch to phone writing view and back to A4. Print pupil and key copies and compare the owner's reference pair. Record where a teacher needed help and which control they expected to find there.
