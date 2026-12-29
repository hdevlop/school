# Word import and editing for exams and assessments

**Next delivery, 29 December 2026.** Follow the [continuous editing plan](../../plans/CONTINUOUS-DOCUMENT-EDITING-PLAN.md), starting with [F1, moving between questions](../../plans/CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f1-move-through-existing-questions-with-the-keyboard).

Steps 0, 10–19 and 21 are implemented. The shared editor and the [Word import checks](REUSABLE-DOCUMENT-EDITOR-PLAN.md#w7--word-papers-in-school) extend Step 17. Step 20 continues in [F12](../../plans/CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f12-restore-earlier-versions).

Make the shared editor familiar to teachers who use Word. Keep direct Word import local, preserve French and Arabic text, and let teachers finish a paper without AI or guided questions.

Deliver one step at a time. Give the owner a sample, the controls to try, test results and known limitations for validation. [Earlier implementation notes and owner checks](EXAM-PAPER-FREE-WRITING-STEPS-1-9.md) are archived separately.

| Step | What the teacher can do | Priority |
| --- | --- | --- |
| 0 | Use a Word-style ribbon with two rows of tools | Start here |
| 10 | Set margins, orientation, headers and footers | High |
| 11 | Write and edit mathematical equations directly | High |
| 12 | Preserve more formatting through Word import and export | High |
| 13 | Find and replace text and use keyboard shortcuts | Medium |
| 14 | Save and reuse personal templates and exercises | Medium |
| 15 | Format words, paragraphs and equations inside table cells | High |
| 16 | Select across text, tables, pictures and questions at once | High |
| 17 | Import Word files with complex layouts more faithfully | High |
| 18 | Have exercises and question numbers recognized without AI | High |
| 19 | Place and resize by dragging | Medium |
| 20 | Return to an earlier version of a paper | Medium |
| 21 | Write full screen, without distractions | Medium |

## Step 0. Word-style ribbon

**Status** — Implemented 2026-12-18, awaiting the owner's walkthrough below. The ribbon is `PaperRibbon.tsx` with its commands in `ribbonTabs.tsx`; the footer is `PaperStatusBar.tsx`. `test-exam-ribbon.mjs` mounts them with the paper. Known limits: Enter after a Sous-titre or a Consigne keeps its spacing, as a paper stores no style name; a short line such as « Exercice 1 » is in the outline without Titre, by an older rule.

**Outcome for the teacher** — Open a paper and start typing immediately. Find font, size, alignment, lists and direction in familiar positions without opening menus. Keep the same controls in the same places when switching between an exam and an assessment.

**Scope** — Replace the separate application header and the desktop toolbar. Keep the school's printed header, A4 sheet, question forms, document format, autosave, undo history and import/export engine intact. Page margins, orientation and running headers belong to Step 10.

### Target layout

The tab strip sits **above two rows of commands**. The small group names sit below both rows. The strip, ribbon and status bar stay in place while only the paper scrolls.

```text
←  Fichier  Accueil  Insertion  Mise en page  Révision    Mathématiques ▾   Copie non publiée   ✓ Enregistré   Imprimer ▾  Publier
            ───────
↶  │ Coller ▾       │ [Police ▾] [12 ▾] A− A+      │ Puces  1.  Retrait − +  LTR RTL │ Normal      Titre    │ + Question   Points
↷  │ Reproduire     │ G  I  S  Couleur  Surligner  │ Gauche  Centre  Droite  Justif.  │ Sous-titre  Consigne │ Convertir  Corrigé  Plan
   │ Presse-papiers │             Police           │           Paragraphe            │        Styles        │       Évaluation
───┴────────────────┴──────────────────────────────┴─────────────────────────────────┴──────────────────────┴────────────────────────
                                            Scrollable paper and editing panels
──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
Pages 4     1 h     12 questions     40/40 pts     ⚠ À vérifier 6                                                 −   100 %   +
```

The sketch spells out icons for clarity. Use the existing theme and icon set. Aim for 34 px for the strip, 30 px per command row and 18 px for group names, about 112 px total. Use 16–18 px icons, thin vertical group dividers, flat buttons, an underline on the active tab and distinct hover, focus, pressed and disabled states. Keep the same ribbon height across tabs. Use the document's actual font and point size in the fields.

### 0.1 Move the header actions and build the frame

**Start here.** Work in [the shared paper components](../../../apps/dashboard/src/features/Exams/paper/components/). Make this first change testable with the existing command buttons before reorganizing them.

| Current code | Change | Keep in place |
| --- | --- | --- |
| [ExamPaperBuilder.tsx](../../../apps/dashboard/src/features/Exams/paper/components/ExamPaperBuilder.tsx) | Pass the existing header data and callbacks to `PreviewPanel` alongside `edit`. Remove the separate `<BuilderHeader>` and its gap once every action has a destination. | Paper state, ownership, dialogs, save retry, import, print, export and publish handlers |
| [BuilderHeader.tsx](../../../apps/dashboard/src/features/Exams/paper/components/BuilderHeader.tsx) | Reuse the back link, title, status badge and `SaveState` in the tab strip. Reuse `PaperSummary` in the footer. | The correct return route for exams versus assessments, translated statuses and score adjustment |
| [PreviewPanel.tsx](../../../apps/dashboard/src/features/Exams/paper/components/PreviewPanel.tsx) | Extract a `PaperRibbon` and a desktop status bar. Render them above and below the existing scroll area, inside the focused view. | The measured scroll area, A4 renderer, side panel, zoom calculation, page reports and mobile dock |

- **Back and title** — Back returns to the correct list. Clicking the title opens details when allowed. Truncate a long title first and expose its full text on hover and keyboard focus. Keep the publication badge separate from save status.
- **Fichier** — Open a menu without changing the selected tab. Include **Importer**, **Modèles**, print and Word export. Reuse `chooseImport` and the current Word-only fallback. Keep **Importer sans IA** available for a Word file. Reuse the same print and export callbacks in **Fichier** and **Imprimer**.
- **Save and publish** — Keep saving, saved, failed and retry states. A failed save must stay visible even at narrow widths. Keep **Publier** prominent when authorized and open the existing confirmation dialog. Preserve `canEdit`, `canPublish`, `exportKey` and feature checks independently. A reader still needs navigation and permitted print/export actions when `edit` is absent.
- **Status bar** — Show the page count from `reportPages`, duration, questions, points and the clickable review count. Move the existing zoom buttons here. Clicking the percentage calls `setZoom(null)` to fit the page again. Reuse the current zoom limits and resize observer.

**Check before continuing** — Open an exam, an assessment and a read-only paper. Verify the return links, details, save retry, import, print, export and publish permissions. Enter focused view and exit with Escape. Confirm that the paper stays mounted and the school header still prints once.

### 0.2 Build Accueil and protect the writing selection

Use `WritingBar` as the starting point. Replace the single scrolling row with groups that each contain an upper row, a lower row and a caption. Put undo and redo in a narrow column before the groups, wired to `edit.onUndo`, `edit.onRedo` and their availability flags.

| Group | Upper row | Lower row | Existing commands to reuse |
| --- | --- | --- | --- |
| Presse-papiers | Coller with plain-text option | Format painter | `target.paste`, `target.pastePlain`, `PainterTool` |
| Police | Family, exact point size, smaller, larger | Bold, italic, underline, colour, highlight, clear formatting | `FontTool`, `SizeField`, `StyleTools`, `ColorChoices`, `HighlightChoices` |
| Paragraphe | Bullets, numbering, decrease/increase indent, LTR, RTL | Left, centre, right, justify, line spacing, settings | `IndentTools`, `ParagraphChoices`, `target.format` |
| Styles | Normal, Titre | Sous-titre, Consigne | Existing paragraph formatting |
| Évaluation | + Question, Points | Transformer en question, Corrigé, Plan | `edit.onInsert`, `PointsTools`, `target.toQuestion`, `keyToggle`, `planTool` |

**Selection rules**

1. Read the active field, selection and pressed states from [styleTarget.ts](../../../apps/dashboard/src/features/Exams/paper/components/styleTarget.ts) via `useStyleTarget()`. Keep Accueil visible before the first click. Enable each action according to its target. A question field can support bold, italic and underline without supporting free-writing paragraph commands.
2. Preserve `data-writing-tools`, `keepWriting(target)` and the existing focus handling for tool buttons. Let the size input take keyboard focus. Enter applies a valid value once, Escape cancels, and closing the control restores the selection. A mixed-size selection shows an empty size field.
3. With two words selected, inline formatting changes only those words. With a caret, bold affects the next typed text. Paragraph tools affect the paragraphs touched by the selection. Keep the current clipboard fallback in [FreeWriting.tsx](../../../apps/dashboard/src/features/Exams/paper/components/FreeWriting.tsx), including the Ctrl+V hint for Word pictures.
4. Implement presets through [writingFormat.ts](../../../apps/dashboard/src/features/Exams/paper/config/writingFormat.ts) as one undoable paragraph change. Suggested defaults for owner review are **Normal** with heading and preset spacing cleared, **Titre** with the existing heading flag, **Sous-titre** with 12 pt before and 6 pt after, and **Consigne** with 6 pt after. Clear the heading flag for the latter two. Preserve inline emphasis, direction, list numbering, points and page breaks. Only **Titre** should create a heading in the outline.

**Check before continuing** — In development and production, open a blank paper and type without clicking elsewhere. Select two words, set 14 pt, apply colour and underline, then undo once. Only underline should disappear. Right-align an Arabic paragraph and verify that the French text stays unchanged. Switch tabs and confirm that the caret and undo history survive.

### 0.3 Organize regular and contextual tabs

Reuse `InsertTools`, `LayoutTools` and `ReviewTools`. Group the commands in two rows using the same spacing as Accueil. Keep the last regular tab in ribbon state. Opening a menu, switching tabs or collapsing the ribbon must never dirty the paper.

| Tab | When available | Commands |
| --- | --- | --- |
| Insertion | Editing | Writing, tables, pictures, maths, answer lines, page breaks, parts, reading text and question content |
| Mise en page | Editing | Paper-wide text sizing, spacing, page breaks and school header settings |
| Révision | Editing | Spelling when enabled, checks, answer key, outline, shortcuts and focused view |
| Création de tableau | `chosenTable` | Cell fill, borders and header row from `TableTools` |
| Disposition | `chosenTable` | Rows, columns, merge, split, alignment and dimensions from `TableTools` |
| Format de l’image | `chosenImage` | Size, alignment, wrap, crop and other existing `ImageTools` actions |
| Question | `activeQuestionId` | Existing `edit.tools` and question-specific insertion actions |

- Derive context from the selected object already tracked in `PreviewPanel`. Select **Disposition** on first entry into a table. Changing cells must leave the teacher's chosen table tab active. Let teachers switch back to Accueil while an object is selected. When the object is deselected or deleted, restore the last regular tab if a contextual tab was active.
- Keep a selected object active while using its ribbon tools or a popover. Move desktop controls out of `FloatingTools` as their ribbon counterparts become available. Render each command set once. Retain on-paper resize handles, **insert here**, answer-area `LinesTools` and the phone controls.

**Check before continuing** — Merge cells, change fill, switch cells, then undo. Crop an image, wrap text, select a question and return to typing. Verify the intended object changes, the appropriate tab appears, and no duplicate toolbar covers the page.

### 0.4 Collapse, narrow screens and accessibility

- **Collapse** — Double-click a regular tab, press Ctrl+F1 or use a labelled collapse button. Leave the strip visible. In collapsed mode, clicking a tab temporarily opens the commands over the paper. Close on Escape or outside click after any open menu has closed. Expanding pins the ribbon again. Persist only the collapsed preference locally, with expanded as the default if storage is unavailable.
- **Desktop and tablet** — Use available container width. Remove the current `@min-[112rem]` restriction on showing the four tab labels. Shorten the title and collapse secondary commands into labelled group menus before using the compact tab menu. At 1280 px, show all regular tabs, font, size, bold, italic, underline, alignment, lists and direction without horizontal scrolling.
- **Phone** — Preserve the existing `dock` branch below 640 px, `WritingTools`, **Plus**, bottom actions and touch-friendly object tools. Provide Back, save failure and retry, and access to file and publish actions after removing the old header. Keep desktop collapse preferences independent of the phone layout.
- **Keyboard and language** — Use a tablist with a labelled panel, arrow keys, Home and End. Keep **Fichier** as a menu button outside the tablist. Give icons translated names, tooltips and visible keyboard focus. Add labels in [the shared locales](../../../packages/contracts/src/locales/) for French, Arabic, English and Spanish. Mirror the interface in Arabic. Changing the interface language must leave paragraph direction unchanged.

### 0.5 Verification and owner handoff

- Add a browser test that mounts the actual ribbon with the paper. The existing writing-focus fixture exercises the field separately. Cover initial focus, popover selection, context changes, collapse and reload, read-only actions and failed-save retry. Assert that tab changes alone trigger no paper change.
- Run `bun test apps/dashboard/tests/features/Exams` and `bun apps/dashboard/scripts/test-exam-writing-focus.mjs`. Run the sibling `test-exam-click-write.mjs`, `test-exam-free-table.mjs`, `test-exam-free-image.mjs`, `test-exam-free-lines.mjs` and `test-exam-free-points.mjs` scripts with Bun. Follow the delivery checks below, including `bun run i18n:check`.
- Capture the expanded ribbon at 1280, 1366, 1440 and 1920 px, plus Arabic, collapsed and phone examples. Check for clipped controls with a long title and an open side panel. Compare the same pupil and answer-key PDFs before and after the change for page count, content and header placement. The ribbon must stay out of both PDFs.

**Owner walkthrough** — Open a blank paper, write “Exercice 1”, apply Titre and type a French instruction followed by Arabic. Format two words, undo, add points and insert a table and picture. Switch contextual tabs, return to writing, collapse the ribbon and reopen the paper. Check the saved formatting and collapse preference. Repeat the editing actions on a phone. Print the pupil copy and verify that it contains no answers or editor controls.

## Step 10. Control page setup

Add editable margins, portrait and landscape orientation, and optional running headers, footers and page numbers. Keep the school's first-page header intact. Preview imported page settings before applying them.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. The page is kept in `paper.header.page` (absent: the paper prints exactly as before) and every size comes from `config/paperPage.ts`, which the screen, the print frame, the Word export and the Word import share. The controls are `components/PageSetup.tsx`: the Mise en page tab on a computer, the Mise en forme sheet on a phone. `test-exam-page-setup.mjs` sets a page from the ribbon and reads the pupil and key PDFs back, in French and Arabic; give it a folder to keep them.

- The running header starts on page 2, below no second school header; the footer and the numbers are on every page. The writing makes room for them.
- A picture too tall for a page on its side prints narrower; the width it was given comes back when the page is turned back.
- Word's page is offered in the import preview, unticked. It applies with the import, in one undo step.

Known limits:

- One orientation for the whole paper: a Word file that mixes both is told so, as are its columns.
- The automatic « 1 / 3 » is not written to Word; « Page et total » and « Page seule » are, as fields.
- Margins go from 0.8 to 4 cm; Word's are brought within them, and the preview says so.
- A question taller than a landscape page with no rows to cut still runs onto a second sheet, as it did upright.

**Owner check.** Switch a wide table to landscape, adjust the margins and add page numbers. Check both pupil and key PDFs for clipping and duplicate headers.

## Step 11. Edit equations directly

Add an equation tool for fractions, roots, powers, indices and grouped expressions. Allow keyboard entry and editing of imported equations. Preserve operand order in Arabic paragraphs and export supported expressions as editable Word equations.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. An equation stays plain notation in the text (`config/writingMath.ts`): `3/4`, `(x+1)/(2)`, `x^2`, `u_(n+1)`, `√((x+1)/2)`, one inside another. The editor is `components/EquationDialog.tsx` over the model in `config/equation.ts`. It opens from **Maths**, the paper's menu, **Alt =** or two clicks on an equation, with a box for each term; `/`, `^` and `_` make the structures as they are typed. Putting it on the paper is one change to undo and keeps the formatting around it. In an Arabic line an expression reads from left to right as a whole, on the screen, in print and in Word. Each expression is one Word equation; a power read from Word stays `x^2`, so it can be edited again. `test-exam-equation.mjs` runs the owner's check.

Known limits:

- Only free writing has the editor. A guided question keeps its simple fractions and powers. Table cells have had it since Step 15.
- Sums, integrals, matrices and accents are not supported; an import says which were left out.
- An expression in Arabic-Indic digits (٣ + ٤) keeps the line's own direction.
- Signs between numbers in an Arabic line (12 − 5) now print from left to right on papers written before too.

**Owner check.** Edit a denominator and exponent inside an Arabic instruction. Undo, export and reimport. Compare the mathematical meaning and printed result.

## Step 12. Improve Word round trips

Use anonymized French and Arabic files covering the new formatting, tables, pictures, page settings and equations. Compare content and order after editing in Word and importing again. Report unsupported changes with their locations. Keep direct conversion local and grading data out of pupil files.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. The export marks points, answer lines and the answer key with styles that have no look of their own and that Word keeps when it saves (`config/docxPackage.ts`); the import reads them back (`config/docxWriting.ts`), so points stay points and answer lines stay answer lines. An answer key says what it is before it is imported. Struck-out words, tracked changes and comments are now reported with their place. Copied words keep their font, size, colour and highlight, from the paper (`config/writingCopy.ts`) or from Word (`config/writingPaste.ts`). `tests/features/Exams/word` holds a French and an Arabic paper changed in Word itself, with the script that changes them; `wordEdited.test.ts` reads them, and `test-exam-word-trip.mjs` imports them on the whole builder, on a computer and a phone.

Known limits:

- A guided question comes back as free writing, with its answer lines.
- What a table's cells do not keep is in Step 15.
- Words copied on the paper leave behind their points and page break.
- From a web page, only bold, italic, underline, colours and highlights are kept, not its fonts or sizes.

**Owner check.** Edit a paragraph, a merged table cell and an equation in Word. Reimport without AI and check the changes, warnings, reading order and answer-key separation.

## Step 13. Find, replace and keyboard shortcuts

Add **Rechercher** and **Remplacer** with previous and next results, a replacement count and one-step undo for replacing all. Make the search scope visible and keep answer keys separate. List the available shortcuts and provide touch equivalents.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. The search itself is `config/paperFind.ts`, over the same list of texts as the spelling check (`config/paperTexts.ts`). Its bar is `components/PaperFind.tsx`, floating over the sheets without moving them. `test-exam-find.mjs` searches, replaces and undoes on a bilingual paper, on a computer, a phone and a paper opened to read.

- **Open it** — Ctrl+F, Ctrl+H, the Édition group of Accueil and Révision, or the phone's ⋯ menu. F3 and Shift+F3 go to the next and previous result. Readers can search, not replace.
- **Copie** and **Corrigé** are searched apart, each with its count. Corrigé shows the answer key while it is searched.
- Case, Arabic vowel marks and tatweel are ignored unless asked for; accents count. New words take the formatting of the first word they replace.
- A replacement that would change which words are blanks, marked words or answers, or make a text too long, is left undone and counted.
- Every shortcut also works with the Arabic keyboard layout on. The list (`?`) gives the way without a keyboard under each one; a phone gained a line break button, under Plus.

Known limits:

- The exam's details in the header, the running header and footer, and words inside pictures, shapes and equations drawn as pictures are not searched.
- Words cannot be found across two paragraphs, nor across a blank.
- A browser without CSS highlights frames the question or cell instead of colouring the words.

**Owner check.** Replace a repeated phrase in a bilingual paper, verify the count and undo once. Confirm that formatting and the answer key are unchanged.

## Step 14. Reuse templates and exercises

Extend the existing templates and question bank so teachers can save their own layouts and reuse selections containing formatted text, pictures, tables and answer areas. Insert independent copies and count their points once.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. What is kept and how it is copied is in `config/paperReuse.ts`; the screens are `components/ReuseDialog.tsx`, `QuestionBank.tsx` and `TemplatesDialog.tsx`. The bank gained two kinds, `selection` and `template`, and an exercise keeps its part's free writing (`blocks`). `test-exam-reuse.mjs` runs the owner's check on the whole builder, on a computer and a phone.

- **Keep** — *Garder* in Accueil, the right-click menu, or the phone's writing bar. It proposes the selected paragraphs, the exercise the caret is in (from its heading to the next one) or everything, each item to tick or untick, with a preview.
- **Insert** — *Insérer depuis la banque* in the right-click menu, or the *Depuis la banque* tab of + Question. Writing goes at the caret, between paragraphs; what holds a question or a part title comes back as a new part. With a table, a picture or an answer area chosen, it goes right after it. An empty paragraph that carries points stays. One undo step, new ids, refused whole when the paper has no room, its questions' pictures included.
- **Templates** — Fichier › Modèles: *Enregistrer cette copie comme modèle*, whole or its layout alone, then *Modèles enregistrés*. The exam keeps its name, class, date and mark; questions' points follow the mark in proportion, unless a question would pass 100 points or a part 1000: they then all stay as written and the teacher is told.
- Saved items follow the bank's sharing rules: private until the teacher shares. A template always starts private; a question, an exercise or an extract starts from that account's last choice on the device.
- A part's title alone cannot be kept: something under it must be ticked too.

Deploy: migration `0170_question_bank_reuse.sql` (two columns and the content check).

Known limits:

- Writing is kept by whole paragraphs, from one place at a time: before the parts, or one part.
- A sub-question kept without its own question becomes a question of its own.
- One question alone from the bank still goes on a paper without its picture when there is no room, and says so.
- Points given to free writing are not scaled when a template meets another mark; the points counter shows the difference.
- A template's running header and footer lines are kept as written.

**Owner check.** Save an exercise, insert it in a second paper, edit its points and verify that the original and saved exercise stay unchanged.

## Step 15. Format words inside table cells

Give a table's cells the tools of free writing: bold, italic, underline and colours; font and size; each paragraph's alignment and direction; lists; equations. Keep it all through undo, merged cells, Word import and export, and the PDF.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. A cell's words stay in the table's `rows`, so older papers open unchanged; their looks are beside them in an optional `formats` list, checked by the contract and the server. No migration. `config/tableWriting.ts` reads a cell as a piece of free writing, so the ribbon, the equation editor, the search and the Word code are the ones the rest of the paper uses. `cellFormat.test.ts` covers the model and the Word round trip; `test-exam-cells.mjs` runs the owner's check on the whole builder in French and Arabic, on a computer and a phone.

- **One cell** — select words, then use Accueil as anywhere on the paper. Enter begins a paragraph, with its own alignment, direction and list.
- **Several cells** — drag over them or Shift+click: a command formats them all, and Delete empties them. One undo step each.
- A paragraph's alignment wins over its column's. Aligning the whole column in Disposition clears the paragraphs' own.
- The up and down arrows go from cell to cell and out of the table; Tab goes to the next cell.
- Tables pasted or imported from Word keep their cells' formatting; the import no longer warns about it.
- Through the paper's own Word copy, cells keep their sizes whatever the paper's text size is, and a blank cell keeps its alignment, direction and list.
- A centred or end-aligned list keeps its bullet or number beside the words, in cells and in free writing.

Known limits:

- A heading row's words are always bold.
- A cell holds 8 paragraphs (4 before), and 240 characters at most, fewer in tables of more than three columns. Word cells with more paragraphs come in on one line, and the import says so.
- Points, page breaks and answer lines do not go inside a cell. Pictures do since Step 17, as do nested Word tables.

**Owner check.** Format a word, a list and an equation in a table, merge two formatted cells and undo. Print, export to Word, change a cell there, import it again and compare.

## Step 16. One selection across the paper

Drag, or Shift with the arrows, from a paragraph through tables, pictures, answer areas and questions, then copy, cut, delete, replace or format what is selected.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. Nothing new is stored: no contract change and no migration. Each text, cell and question is an editable field of its own, which no browser selects past, so the selection is the editor's: `config/paperSpan.ts` reads the paper as one ordered list and makes every change to it, and `PaperSpan.tsx` holds the mouse, the keyboard, touch and the clipboard. `paperSpan.test.ts` removes every possible selection of a sample paper and puts it back; `test-exam-span.mjs` runs the owner's check on the whole builder in French and Arabic, on a computer and a phone.

- **Select** — drag from any text, past the edge of the window if need be. Or Shift+click, or Shift and the arrows at a text's edge: ← → by the letter, ↑ ↓ by the paragraph. Ctrl+A selects the text, and once more the whole paper. On a phone: Sélectionner, then touch where it ends.
- **What is taken** — words to the letter. A table, a picture, an answer area and a question are taken whole. A part's title goes only with the whole part.
- **Then** — copy, cut, delete, type or paste over it, format it, or keep it for another paper, from the keyboard, the ribbon, the right-click menu or the phone's row. Each is one step to undo.
- **Paste** — in this paper, or in another one open in the same browser, everything comes back as it was, questions and their answers with it. In Word or a message, questions are copied as the pupils read them, never with an answer, and tables with their cells' pictures.
- **Paste over a selection** — it is replaced only once what is pasted is read and agreed to. A warning refused, or a picture that cannot be read, leaves the paper and the selection as they were.
- Deleted questions are said, with Annuler beside.

Known limits:

- Formatting reaches free writing and tables. A question keeps its own, set in its tools.
- The paper's header and the reading text are not part of the selection.
- Shift with ↑ ↓ goes by the paragraph, not the line.
- Once the paper it was copied from is closed or reloaded, a copy pastes as another program would read it. To keep it, use Garder.
- The same happens with the menu's Coller in a browser that cleans what a page reads from the clipboard. Ctrl+V always brings the copy back whole.

**Owner check.** Drag from the middle of one paragraph to the middle of another, over a table and a picture. Copy it into a second paper, cut it in the first, undo, then make it bold. Do the same on a phone.

## Step 17. Complex Word layouts

**26 December 2026 update.** The default editor uses `najm-editor@0.5.1`. For a whole paper, the preview lets a teacher keep the Word letterhead once as editable content or use the school header. The school header is the default. The choice also applies to printing and Word export. The switch in Details can restore the school header. The original imported text and logo remain editable in the body.

Check the line in CE2 question 6, the Arabic name and mark in 6ème and CM2, and the Arabic true/false grid. Simple standalone Word lines and uncropped Najm shapes are editable after reopening. Arbitrary grouped drawings and precise Word pagination remain limitations.

Text boxes, columns, floating pictures, nested tables and section changes, kept where the paper can hold them and reported where it cannot.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. The work started from ten of the school's own files, compared with Word's own pages. Most losses had one cause, that a table's cell could not hold a picture, so cells now can: an optional `pictures` list in the table, checked by the contract and the server. No migration. `config/docxLayout.ts` holds the geometry (tables joined, boxes put in rows) and `config/docxWriting.ts` reads the layouts. `wordLayout.test.ts` covers each one with files of invented words; `test-exam-word-layout.mjs` imports them on the whole builder in French and Arabic, on a computer and a phone.

What a Word file now brings:

- **Nested tables** — joined to the table around them as one table, with its merges, colours, pictures and frame. Too large to join, their contents follow in order, and the import says so.
- **Pictures in cells** — kept in their cell, over or under its words. A logo in the school's header goes with the header.
- **Pictures side by side** — a row without lines.
- **Floating pictures** — a list of short words with a picture floating by each becomes pairs. Any other goes after its paragraph, at its side of the page, and is told.
- **Text boxes** — side by side, a row of cells in the order the page shows. As wide as the page, a frame around their text. An empty large one is a box to answer in. Any other is a paragraph, told.
- **Framed texts** — a reading text in a frame keeps it, whether Word drew it as a one-cell table or as paragraph borders.
- **Columns and sections** — columns the teacher broke stand side by side. Those Word fills by itself are written one after the other, and the import says where. A section that begins a page begins one here.

On the paper, the *Disposition* tab of a chosen table has an **Image** group: put a picture in the chosen cell, make it larger or smaller, put it under the words, remove it. On a phone it is in the table's tools. Pictures pasted from Word in a table stay in their cells, and Word's export keeps them there, over or under the words, in a repeated heading row too. With the AI import, the pictures it leaves out are put back in the same way.

Known limits:

- A paper holds 60 small pictures (40 before): those of cells, answer choices and matching rows together.
- A cell's picture is kept lighter than one on its own. A large detailed map is better outside a table.
- A frame longer than a page comes in as words, and the import says so.
- Shapes drawn in Word (ovals, arrows, speech bubbles) still have nothing to keep: a word marks where to redo them.
- A box or picture placed by hand on top of a line, such as a number over a dotted blank, comes after that line.
- One paper has one orientation: a file that mixes them says where the turned pages begin.

**Owner check.** Import the school's own « Evaluations SVT », « التربية الاسلامية » and « القراءة » files without AI and compare them with Word. Put a picture in a cell, resize it, undo, print, then export to Word.

## Step 18. Exercises recognized without AI

Propose « Exercice 1 », « التمرين الأول », « 1) », « a) » and their points as exercises and questions. The teacher confirms before anything changes.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. Nothing new is stored: no contract change and no migration. `config/writtenExercises.ts` reads the whole paper and makes each question through `config/writingQuestion.ts`, the code behind *Transformer en question*. `writtenExercises.test.ts` covers the rules and checks that no word is lost whatever is ticked; `test-exam-exercises.mjs` runs the whole builder in French and Arabic, on a computer and a phone. The rules were set on the school's ten files.

*Insertion › Reconnaître*, the Plan, or a phone's **…** menu opens the list of what was found, beside the paper it would make. The Word import can open it next. Everything is read on the device.

- **Exercises** — « Exercice 1 », « Partie II », « Première partie », « الوضعية الثانية », and series such as « I- », « II- » or « أولا : ». Each becomes a part, with the points written beside it.
- **Questions** — « 1) », « 2- », « 3. », « 1/ », « Question 4 », Word's automatic numbers. « a) b) » or « A) B) » become sub-questions, or the answers of a multiple choice when they are short and ask nothing. Between a question the paper has and its sub-questions, they become sub-questions of it; an exercise written there stays written. Operations and dotted blanks are recognized too.
- **Points** — « (2 pts) », « (/5) », « 1,5 pt », « (٣ نقط) ». An exercise's points are shared among its questions that have none. « x/2 », « (x + 1)/3 » and « س/٢ » are quotients, not marks.
- **Choose** — tick, then change the type or the points. Points not changed by hand follow what is ticked: a question whose sub-questions are left out has them all. The « * » of a right answer is never printed, whatever the type. *Consigne seule* leaves the rest written under the question as it is.
- **What is left** — tables, pictures, reading texts, coloured words and anything not recognized stay on the paper as written, in their place.
- **Exercises in a frame** — taken out of their table only when asked, or when the paper has no others.
- It is one change: one undo gives the writing back.

Known limits:

- Questions and titles take the paper's font, size and colours. Bold, italic and underline stay in questions.
- Four types are proposed: short answer, multiple choice, operations, words to complete. « Relie » and « Vrai ou faux » stay short answers, their words as written; the type can be changed on the question afterwards.
- A line without a number is not a question, unless its exercise has no numbers at all.
- An exam (not a class test) prints its own numeral before a part: « I. Exercice 1 ».
- A title over 200 characters keeps the exercise's name; its other words stay written under it.
- Marks need a space or dots before « /5 ». After one or two letters (« ab / 2 ») they stay in the words, to be given by hand.
- What is left unticked, or under *Consigne seule*, stays exactly as typed, a « * » included.
- A paper holds 20 parts. A file of several evaluations, such as « Evaluations SVT » with its 24 exercises, must be ticked one evaluation at a time.

**Owner check.** Import « Contrôle continu ce2 » and « الصرف والتحويل » with *Proposer ensuite ses exercices* ticked. Change a type and some points, leave one question out, confirm, then undo. Write « Exercice 1 (5 pts) », « 1) » and « a) » on a new paper and do the same on a phone.

## Step 19. Drag and drop

Move and resize pictures, tables and answer areas on the sheet, with a keyboard and touch equivalent.

**Status** — Implemented 2026-12-19, awaiting the owner's check below. Nothing new is stored: no contract change and no migration. `config/paperMove.ts` holds the rules of where a block may go, and `components/blockDrag.tsx` follows the pointer and draws the handles. `paperMove.test.ts` checks that nothing is lost or doubled wherever a block goes; `test-exam-drag.mjs` drags on the whole builder in French and Arabic, with a mouse and with a finger.

| | Mouse | Keyboard | Touch |
| --- | --- | --- | --- |
| Move a picture or an answer area | Drag it | Alt ↑ / Alt ↓ | Its ✥ handle, once chosen |
| Move a table | Its ✥ handle, at its corner as in Word | Alt ↑ / Alt ↓ from a cell | The same handle, once a cell is chosen |
| Resize a picture | Its corner | + / − | Its corner |
| Change the number of answer lines | The lower edge | + / − | The lower edge |
| Resize a column or a row | Any border | The tools in *Disposition* | The round handles of the chosen cell |

- **A line shows the landing place**, between two paragraphs, blocks or questions. For a picture, a thicker part shows its side: bring it to the left, the middle or the right.
- The sheets scroll when the pointer is near the top or bottom edge, so a block can go to another page.
- The paper changes only when the block is let go. Escape gives a move up. Each drag is one undo step, however long it rests on the way.
- The lines of an open question are pulled by their lower edge too.
- The *Disposition* tab, and a phone's table tools, have new *up* and *down* buttons.
- Handles keep the same size on the screen at any zoom, and are never printed.
- Fixed on the way: on a phone, the first touch on a picture, an answer area or a question just after writing was lost, and a picture's corner was too small for a finger.

Known limits:

- A block goes between paragraphs, not to a free position on the page. Text runs beside a picture only with *Texte à côté*.
- A drag moves one block. To move several things, select them, then cut and paste.
- Dragging an answer area moves it alone. Alt ↑ / Alt ↓ take its instruction along.
- A drag that starts on a picture or an answer area now moves it. To select across them, start in a text, or use Shift + click.
- A table is always as wide as the writing. Questions and their own pictures are moved from the Plan and their panel.
- A word problem's box is sized in its question's tools, not by its edge.

**Owner check.** On a paper with a picture, a table and answer lines: drag each one above another paragraph, then undo. Bring the picture to the right. Pull the area's lower edge, then a row's border. Do the same on a phone with the handles.

## Steps 20–21. Next improvements

### Step 20. Versions

Proposed in [F12, restore earlier versions](../../plans/CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f12-restore-earlier-versions). Keep earlier versions of a paper, show what changed and restore one without losing the current one. Needs a migration.

### Step 21. Full-screen writing

Implemented for editable exams and assessments in the shared editor. Choose **Affichage → Mode Focus**. On a phone choose **Affichage** at the foot of the screen, then **Plus → Mode Focus**.

- The paper fills the app window. The ribbon, rulers and side panel are hidden. The browser keeps its own controls.
- Use **Outils** to show or hide the same editing tools. **Alt+F10** shows and focuses the ribbon. A failed save still offers a retry while the tools are hidden.
- Use **Échap** or **Quitter le mode Focus** to return. This view does not change the paper, its printed layout or its undo history.

**Teacher check.** Type in the middle of a paragraph, open the tools, hide them and continue typing at the same spot. Try the phone controls in Arabic. The browser checks include a failed save, retry and undo.

```sh
bun apps/dashboard/scripts/test-exam-document.mjs "full-screen writing"
```

## Checks for every delivery

- **Local conversion.** Verify with a network trace that opening, previewing and cancelling a Word file send neither the file nor its contents to an AI or conversion service. After confirmation, only the ordinary draft save should persist the converted paper.
- **File safety.** Bound compressed and expanded size, entry count and image dimensions before expensive processing. Reject corrupt, encrypted, macro-enabled or unsupported files with a useful message. Ignore external relationships and active content. Never fetch linked resources or truncate content to fit a limit.
- **Compatibility.** Test an older paper, a populated draft and an existing published paper through both owner workflows. Preserve read-only access, year and section boundaries. Extend shared contracts and strict validation together when new fields are needed.
- **Teacher experience.** Check desktop keyboard use, touch, French and Arabic, focus restoration, undo and redo, failed-save recovery, reopening and PDF output. Use anonymized Word fixtures. Include an unsupported example and verify that cancellation preserves the original.
- **Verification.** Start with focused parser and browser tests. Run the relevant exam, assessment and contract tests, translation checks, workspace boundaries, type checks, lint and production build for implementation changes. Record unresolved differences with the sample that reproduces them.
