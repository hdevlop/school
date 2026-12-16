# Free writing in the current exam and assessment editor

Revised 2026-12-16 · **Écriture libre · الكتابة الحرة** · Step 3 captured Word paste passed

**[Step 3](#step-3-paste-formatted-word-content) is ready for your decision.** The captured Word clipboard now passes the spacing regression. For a live recheck, paste the exercise through “Bon courage !” and confirm the underline starts at the first letter of “ordre décroissant”.

**You validate each change in the existing editor.** After each step, the developer runs the relevant checks, gives you the short exercise below and records your feedback. Fix problems in that step before moving on. The next step starts when you accept the current one. There is no separate experimental page, preliminary migration project or external teacher trial.

[Free writing](#step-1-write-directly-on-the-paper) · [Formatting](#step-2-familiar-formatting) · [Word paste](#step-3-paste-formatted-word-content) · [Later features](#remaining-steps) · [Checks for every change](#checks-for-every-change) · [Validation log](#validation-log)

## Delivery order

| Step | What you can do after this change | Status |
| --- | --- | --- |
| 1 | Write French or Arabic text anywhere in the paper flow, save it and print it | Implemented |
| 2 | Format a selection or paragraph with familiar Word controls | Implemented, first focus fixed |
| 3 | Paste from Word with supported formatting preserved | **Ready for your check** |
| 4 | Insert and edit ordinary tables and pictures | **Ready for your check** |
| 5 | Add and resize spaces for pupil answers | **Ready for your check** |
| 6 | Give an instruction points without creating a guided question | **Ready for your check** |
| 6b | Click anywhere on the paper and type, with no **Texte libre** first | **Ready for your check** |
| 7 | Turn selected text into a guided question when useful | Planned |
| 8 | Fine-tune page breaks and navigate long papers | Planned |

Every step includes the changes it needs to display, store, reopen, undo, preview and print its own content. The sequence follows your feedback. A later feature can move up if it solves a problem you encounter.

## Step 1. Write directly on the paper

### What changes on screen

Keep the existing paths for exams and assessments, the toolbar, school header, logos, name and class fields, score box, page background, zoom and save status. Use the same builder for both owners.

```text
Mathématiques · Niveau 6 · A                 Enregistré        Imprimer la copie   Publier
+ Question    Texte libre    Partie    Texte support    Annuler    Rétablir    …    Plan

                                 Arrêt bilan · Niveau 6
                                      Mathématiques

                     Nom et prénom ____________    Classe ______

                     | Écrivez ici ou collez votre texte…
```

- On a new writable paper, place the desktop caret in the blank body under the header. A teacher can type immediately. On a phone, a tap starts editing and opens the keyboard. Opening a saved paper should preserve its content and avoid moving the reader unexpectedly.
- Show **Écrivez ici ou collez votre texte…** only in an empty editing area. The Arabic prompt is **اكتب هنا أو ألصق النص…**. The prompt is never persisted, measured as content or printed.
- Click the blank line before, between or after questions to write there. Offer **Texte libre** as the keyboard and touch equivalent. If a question is selected, insert after it. If there is no selection, append at the end. Ordinary typing keeps the question panel closed.
- Enter starts a new paragraph. Shift+Enter inserts a soft line break. Backspace joins paragraphs. Selection, cut, copy, paste, undo and redo work within the text. Arrow keys let the writer leave a text area and reach adjacent content. Backspace at the start of an area must never silently delete a neighboring question.
- **+ Question** still opens the existing type chooser. When invoked inside free text, insert the question at the caret, keeping text on both sides. Cancel leaves the body and selection unchanged. Inserting a question between paragraphs and undoing it must restore the original text as one action.
- Preserve French, Arabic, punctuation, diacritics, decimal commas and mathematical symbols. Derive direction per paragraph from its content, with the paper language as fallback. A French calculation in an Arabic paper must remain readable. Wait for text composition to finish before moving the caret or applying shortcuts.
- Paste ordinary text with paragraph breaks, including anything before the first numbered item and after the last. Keep **Importer avec l’IA** separate. Never classify text, add question numbers, assign marks or send content to an AI service during normal typing or paste.
- A text-only paper is valid. No automatic “Partie I”, reading instruction, question badge, answer space, missing-key reminder or points mismatch. Keep the exam's existing score denominator and school identity. **Texte support** keeps its current role as the dedicated reading passage.

**Step 1 boundary.** Free writing follows the normal reading order of the page. It does not require drag-anywhere text boxes, a new rich-text library, advanced styling, Word formatting import or automatic question recognition. Existing formatting and specialized question features remain available.

### Your first validation

Use a disposable assessment and a copy of an existing exam in the normal editor. Start with the following text, then use one of your own Word exercises.

```text
Justifie toutes tes réponses.

Exercice 1
Je pose et j’effectue.
2 766,16 ÷ 56,8 =

التمرين الثاني
أرتّب الأعداد من الأكبر إلى الأصغر.
55,43 – 55,34 – 55,004

Bon courage !
```

- [ ] Open a blank assessment and type the first line without clicking **+ Question** or opening a form.
- [ ] Paste the remaining text. Check the first and last lines, paragraph breaks, Arabic direction and mathematical signs.
- [ ] Add a paragraph, undo it and redo it. Let autosave finish while the cursor stays in the middle of a sentence. Keep typing.
- [ ] Reopen the paper. Confirm all text is present and the editor accepts a paper with zero questions.
- [ ] On the exam, insert text between two existing questions. Add a guided question inside that text, undo the insertion and verify the original order and wording.
- [ ] Preview the pupil copy and print to PDF. Repeat with enough text for two pages. Confirm that nothing is clipped or repeated and that no edit hints or answers appear.
- [ ] Confirm the existing question bank, templates, structured questions, **Texte support** and **Corrigé** still open. Verify that applying a replacement template asks before overwriting a text-only paper.

**Ready for Step 2** when you can complete that exercise comfortably and have accepted the result. If typing still feels awkward, fix the caret, keyboard or paste behavior first.

### Implementation checklist for Step 1

Work in the existing feature at [apps/dashboard/src/features/Exams/paper](../../apps/dashboard/src/features/Exams/paper/). Recheck the working tree before editing. Keep the user's ongoing builder changes intact.

| Area | Required work |
| --- | --- |
| Document content | Add a small, optional free-text representation in [examPaper.ts](../../packages/contracts/src/examPaper.ts). Keep `ExamPaperQuestion`, `ExamPaperPart.questions` and the dedicated reading passage intact. |
| Empty state | Update `startingPaper`, `openedPaper`, `clearedPaper`, `isPaperBlank` and `paperIssues`. A new paper can have `parts: []`. Opening a text-only paper must never clear it or send a write. Separate “has printable content” from “has guided questions”. |
| Editing | In [PaperEditing.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperEditing.tsx), reuse caret, selection, paste and styling helpers where appropriate. Add a multiline free-writing area with a consistent caret across paragraphs. Reuse the current focus mechanism. |
| Commands | In [ExamPaperBuilder.tsx](../../apps/dashboard/src/features/Exams/paper/components/ExamPaperBuilder.tsx) and `PreviewPanel.tsx`, wire typing and **Texte libre** to one insertion command. Keep `+ Question`, **Partie** and **Texte support** distinct. Update Plan and its move actions to respect the visible order. |
| Saving | Connect input to [useExamPaperEditor.ts](../../apps/dashboard/src/features/Exams/paper/hooks/useExamPaperEditor.ts) and `paperUndoStore.ts`. Preserve debounced saves, grouped typing, structural undo and revision-matched recovery. A writer who never blurs the field must still see their edits saved. |
| Rendering | Extend [PaperPreview.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperPreview.tsx), [paperPages.ts](../../apps/dashboard/src/features/Exams/paper/config/paperPages.ts) and `paperDocument.ts`. Render each free-text block in the same place on screen, in the pupil copy and in the key. Only existing key data differs between variants. |
| Validation | Extend [ExamPaperDto.ts](../../packages/server/src/modules/exams/ExamPaperDto.ts) for both owners. Keep strict validation, the existing route permissions, selected year and target sections. Include both save and publish tests. |
| Feedback | Update the empty hint, toolbar label, shortcut help, summary and review messages in [shared locales](../../packages/contracts/src/locales/). Check French and Arabic layouts and include English and Spanish translations. |

### Small storage change inside Step 1

**Stored representation.** An optional paper-level collection supports writing before any part exists and keeps the question bank’s shared part schema intact. Both editors store these fields in the existing version 1 paper.

```ts
type FreeTextBlock = {
  id: string
  kind: 'text'
  partId: string | null
  beforeQuestionId: string | null
  paragraphs: string[]
}

// Optional field on the existing ExamPaper
// freeBlocks?: FreeTextBlock[]
```

- A null `partId` means the opening body after the school header and any dedicated reading passage, before the first part. In that case `beforeQuestionId` is null. Inside a part, a question ID places the block immediately before that question. A null question ID puts it at the end of the part. Blocks at the same location follow array order. A paragraph entry can contain a soft line break. Preserve internal blank paragraphs.
- Use one shared ordering helper for editing, Plan, measurement, print and export. Keep only one copy of each text and question. Never store arbitrary HTML, screen placeholders, automatic page boundaries or caret coordinates in the paper.
- Build commands from the visible sequence. When inserting a question into text, split the block at the caret and place both halves in their correct locations. When the first question creates a part, keep the prefix in the opening body and the suffix after the new question. Skip empty fragments.
- Moving or deleting a question leaves independent text in its original gap. Recalculate its anchor against the next surviving question or part end. Moving a whole part includes its text. Duplicating a part creates fresh block and question IDs with remapped references. Warn before deleting a part containing text. Undo restores all affected IDs and ordering.
- Preserve text when inserting from the bank or importing additional questions. The bank currently saves structured questions and exercises. If a mixed part cannot be saved there losslessly, explain this and offer to save the selected guided question. Never report a successful whole-part save that omitted text.
- Missing `freeBlocks` on an existing paper means no free content. Validate IDs, anchor membership, block and paragraph counts, text size and the full request size. Define shared limits based on actual school papers and transport capacity. Reject an over-limit paste before replacing the selection. Do not silently truncate.
- Keep both owners' existing JSONB draft and published columns. Opening old papers requires no conversion or rewrite. Deliver readers and validators with the feature before allowing the first mixed save. Ensure outdated clients cannot silently drop stored free content. One option is to require an explicit `freeBlocks` field on updates to previously mixed drafts, with `[]` representing deliberate removal. Reject incompatible saves and publication attempts with a reload message.
- Keep permission and version checks in the existing Najm flow. Keep business decisions in services and conditional database writes in repositories. If this incremental representation fails the insertion, move or round-trip tests, revise it within Step 1 before saving real papers. Do not begin a separate whole-editor migration.

### Editing and print reliability in Step 1

1. **Preserve the cursor.** Keep a stable editable region for the active block. Track selection by block ID and text offset when layout changes. Do not recreate it on every keystroke, server response or page measurement. Render inactive text and print output from the saved document model.
2. **Preserve changes.** Retain the current 500 ms idle save and 3 s maximum wait during continued typing. Keep one write in flight and send newer changes afterwards. Flush the latest local input before preview, print, publish or navigation. On error keep the draft, display **Réessayer**, and avoid reporting a successful save. Publish only a confirmed saved draft.
3. **Preserve undo.** Use one history for edits to the body. Keep typing grouped. Paste, insertion, deletion, moves, duplicate and template replacement each create a distinct undo step. Do not allow native undo and the builder's undo to both consume the same shortcut.
4. **Support two pages immediately.** Extend the current A4 measurement to break free text between paragraphs and split a long paragraph at measured line boundaries. Preserve blank lines and Arabic combining marks. Keep one active edit surface even when the read-only representation spans sheets. Recalculate after fonts load. Do not print hidden measurement content.
5. **Protect existing papers.** Check `paperIssues`, `paperKeyIssues`, summary counts, template replacement, duplication, imports and `paperTestParts`. Free text contributes no question count, report entry or expected answer. Preserve existing section IDs and class-report counts. A blank placeholder alone never qualifies as content.

## Remaining steps

Implement one feature at a time in the same editor. Extend the saved block types only when a feature needs them. Each step retains all previously accepted behavior.

### Step 2. Familiar formatting

The formatting row follows the cursor in **Texte libre**. A blank paper on desktop focuses the first line automatically. On a phone, tap the text to start. On a narrow screen, swipe across the row to reach the paragraph and direction controls.

- **Sélection** applies bold, italic, underline and one of five text sizes. Ctrl/Cmd+B, I and U work on selected text. At an insertion point, the setting applies to the text you type next.
- **Paragraphe** offers a title, left, center, right or justified alignment, bullets, numbering, line spacing and automatic, left-to-right or right-to-left direction. Click an active title, list, spacing or alignment control again to remove the override. Enter continues a list. Enter on an empty item ends the list. Shift+Enter stays in the same paragraph.
- **Toute la copie** controls overall size and spacing. The separate reading passage and guided questions keep their existing tools.

**Your check**

- [x] Select the title of the [sample exercise](#your-first-validation) and use **Titre**. Select two words in the instructions and underline them. Enlarge only the calculation.
- [x] Right-align the Arabic paragraph and set its direction to right-to-left. Confirm the French paragraphs are unchanged.
- [x] Make a numbered list, add another item with Enter, then press Enter again on the empty item. Change line spacing and undo and redo it.
- [x] Insert a question in styled text, undo that change, then reopen and print the paper. Check all formatting and the page breaks.
- [ ] Recheck the formatting row immediately after desktop autofocus on a blank paper. Confirm that typing, selecting and using shortcuts work without refocusing.

**Implementation.** Each block retains its original string paragraphs. Optional typed runs record selection styles, and an optional layout array records paragraph settings by index. Existing plain-text papers open without a migration. The editable surface and printed copy share the same rendering code. Pagination measures styled line boxes.

**Developer checks.** The [formatting tests](../../apps/dashboard/tests/features/Exams/writingFormat.test.ts) cover overlapping styles, Arabic diacritics, paragraph changes, edits, inserting questions and list continuation across pages. The [service tests](../../packages/server/tests/exams/ExamPaperWriting.test.ts) verify strict validation and formatted saves and publication for both owners. Isolated Chrome checks with synthetic papers covered toolbar actions, shortcuts, list editing, undo, redo, simulated autosave and reload, mobile input and PDF pagination. The [first-focus browser check](../../apps/dashboard/scripts/test-exam-writing-focus.mjs) runs the real writing field in React Strict Mode with both development and production builds. Run `bun apps/dashboard/scripts/test-exam-writing-focus.mjs` from the repository root.

**Validation feedback.** The formatting exercise, shortcuts after refocusing, autosave and reload, question insertion and undo, two-page PDF and phone controls passed. The desktop row initially disappeared in development because Strict Mode released the toolbar registration while the field still had focus. Setup now restores registration for the focused field.

**Decisions.** Both follow Word. Text typed inside a paragraph takes the style of the character before it, and at the start of a paragraph the style of the character after it. So typing at the start of enlarged text keeps its size, as it already did. A numbered list cut by a guided question, answer lines, a picture or a table now goes on counting after it, as Word continues a list past what interrupts it. A paragraph that is not numbered, or the end of a part, still starts the next list at 1. The [list tests](../../apps/dashboard/tests/features/Exams/freeLists.test.ts) pin both cases. Earlier, the list started again at 1 after the interruption.

### Step 3. Paste formatted Word content

Use **Ctrl/Cmd+V** in the free-writing area. The editor keeps paragraphs, soft breaks, supported emphasis, headings, lists, alignment and explicit direction. It maps common inline font sizes and line spacing to the existing controls. Pasting does not create questions or assign points.

Use **Coller sans mise en forme** in the selection toolbar or **Ctrl/Cmd+Shift+V** to paste text using the destination formatting. The button reads plain text only when clicked. If the browser denies clipboard access, use the shortcut.

**Your check**

- [ ] Copy a real Word exercise with an introduction, a bold heading, Arabic text, an automatic numbered list, one typed number and “Bon courage !”. Paste on a new paper and check the first and last lines, direction, emphasis and numbering.
- [ ] Paste over selected, styled words. Undo once, check the original words and formatting, then redo. Reopen the saved paper and check print preview.
- [ ] Try the plain-paste button and shortcut. Confirm the source styles are gone.
- [ ] Copy text with a table or picture. Cancel and check the selection. Repeat and accept the readable text. A picture by itself should leave the paper unchanged.

**Implementation.** The [clipboard reader](../../apps/dashboard/src/features/Exams/paper/config/writingPaste.ts) reads HTML inside a detached template. Only supported values and text enter the existing writing model. Word’s generated markers and ordinary HTML lists are separate from numbers typed in a sentence. Nonstandard starting numbers can be retained as literal text. Clipboard processing stays local. DOCX file import, AI import and optional question recognition remain separate.

**Limits.** Complex styling can require simplification. The editor asks before reducing detected unsupported objects to text or using the plain copy when the rich copy appears incomplete. Tables and images remain scheduled for Step 4. This step does not reproduce Word themes, fonts or multilevel list indentation.

**Validation feedback.** The initial desktop Word paste underlined the space before “ordre décroissant”. The reader now keeps the space’s original style. Word supplied left alignment for the right-to-left Arabic paragraph and no centring for “Bon courage !” in this selection. Both remain unchanged.

**Developer checks.** The [browser check](../../apps/dashboard/scripts/test-exam-writing-focus.mjs) replays the [captured Word clipboard](../../apps/dashboard/tests/features/Exams/fixtures/) in development and production. It checks all seven paragraphs, the exact underline, heading, Arabic direction and alignment, automatic and typed numbers, emphasis, size and single-step undo. Separate synthetic preview checks covered touch input, autosave, reopening, undo, redo and a two-page PDF with 70 ordered items. After the fix, a signed-in check pasted a fresh copy from desktop Word into the running dashboard. All seven paragraphs and both list numbers arrived, and the underline starts at “ordre”, not on the space before it.

### Step 4. Ordinary tables and images

**Add** **Insérer → Tableau** and **Insérer → Image** at the caret. Support editable rectangular cells, adding and deleting rows or columns, column alignment, inserting a picture, resizing it proportionally, moving it and removing it. Keep graded question tables and figures available separately.

**Implementation.** Extend the ordered blocks with typed table and image variants. Reuse the paper's image compression, PNG/JPEG/WebP validation, dimension and size limits. Count ordinary and guided images together. Extend Step 3 paste for simple tables and supported embedded pictures. Flag merged cells, unavailable pictures and unsupported floating objects. Split long tables at row boundaries and keep the header understandable on the next page. Preserve image aspect ratio and prevent clipping.

**Your check**

- [ ] Copy a divisibility table from Word and paste it under an instruction. Edit one value, add a row with **Ajouter une ligne**, then use **Écrire après** to continue below it.
- [ ] Use **Insérer → Image** for a geometry diagram. Drag its corner to resize it, then try **+** / **−** and the alignment buttons. Move it with **Alt+↑** / **Alt+↓**. Reopen the paper and inspect the PDF.
- [ ] Insert a picture taller than a page. The editor explains the reduced width before inserting it. Cancel once, then accept and check that it fits on its sheet.
- [ ] Paste a screenshot by itself. Then copy text that contains a picture and read the message.

**Pictures.** A picture is inserted at the caret, chosen, and keeps its proportions. The toolbar shows its width, the alignment, a paragraph up or down, **Écrire après l’image** and delete. **Delete** removes it, **Échap** or **Entrée** continues writing after it, and each drag is one undo step. Images are compressed to PNG or JPEG with the paper's existing limits. Ordinary pictures and question pictures share the paper's budget of 12. A picture never grows beyond one printed page. A tall one is reduced before insertion, and the editor says so first.

**Tables.** Pasted Word tables become editable rectangular tables, and **Insérer → Tableau** makes one at the caret. Rows and columns can be added and deleted, and each column aligned. The first row can be a heading repeated on the next page. Long tables break between rows.

**Limits.** Pictures move one paragraph at a time and do not float or wrap with text. Pictures inside copied text cannot come with it. The editor offers the readable text and suggests copying each picture alone or using **Insérer → Image**. Merged cells are refused with the same choice.

**Validation feedback.** The live check found that the text area after a picture covered the lower half of its resize corner. The corner now sits above it, and the browser check fails if any part of it is covered.

**Developer checks.** The [picture tests](../../apps/dashboard/tests/features/Exams/freeImage.test.ts) cover insertion without blank lines, size limits, the shared budget and moves across questions. The [server tests](../../packages/server/tests/exams/ExamPaperWriting.test.ts) refuse SVG, remote, oversized and distorted pictures and a 13th picture. The [picture browser check](../../apps/dashboard/scripts/test-exam-free-image.mjs) and [table browser check](../../apps/dashboard/scripts/test-exam-free-table.mjs) run the real editor in Chrome. A signed-in check in the running dashboard pasted a divisibility table from desktop Word, edited a value, added a row, inserted and resized a geometry diagram, refused then accepted a tall picture, reopened and printed a two-page PDF.

### Step 5. Answer space

**Add** a visible **Lignes de réponse** action. Insert three dotted lines below the current instruction by default. Allow 1–30 lines, the existing ruling choices and an optional empty writing box. Place the next caret below the answer area.

**Implementation.** Store answer space as its own typed block with a stable association to its instruction. Moving the instruction carries its answer area. Deleting the instruction alone keeps the lines independently editable. Never add question numbers or marks automatically. Keep the first writing line with the instruction on the printed page where possible.

**Your check**

- [ ] Type an instruction and click **Lignes de réponse** at the start of the writing row. Three dotted lines appear under it and the caret goes below them.
- [ ] Click the lines. Use **+** to make six, then try **Seyès**, **Grand Seyès** and **Cadre vide**. Undo once.
- [ ] Type a second instruction below and give it lines too. Put the caret in the first exercise, select it with **Ctrl+A** and use **Descendre le paragraphe** (or **Alt+Maj+↓**) until it is below the second exercise. Its six lines move with it.
- [ ] Reopen, then print. Each area follows its instruction and the lines have room for handwriting.

**What is added.** **Lignes de réponse** is the first button of the writing row and is also in **Insérer**. It puts three dotted lines under the paragraph that holds the caret, wherever the caret is in that paragraph. When the caret is on an empty line, the lines replace it. A chosen area shows its own toolbar: one to thirty lines, **Pointillés**, **Seyès**, **Grand Seyès** or **Cadre vide**, a move up or down with its instruction, **Écrire après** and delete. **Delete**, **Échap**, **+**, **−** and **Alt+↑/↓** work on it from the keyboard. The writing row also gains **Monter/Descendre le paragraphe**, Word's **Alt+Maj+↑/↓**. They move the selected paragraphs and carry the answer areas under them, crossing a question as pictures do. No number or point is ever added.

**Implementation.** An answer area is its own typed block. Its instruction is the paragraph directly above it: a move carries the area with that paragraph. If that paragraph is deleted, the area stays and can still be edited; the paragraph now above it becomes its instruction, as a Word table follows the paragraph before it. The lines break between pages like written text. The instruction's last line moves to the next page when its first answer line would not fit, so they always print together. An empty box is as tall as its lines would be. On an Arabic paper the Seyès ruling is mirrored.

**Limits.** An area belongs to one paragraph. To move an exercise with a title, select the title and the instruction together. One move goes past one paragraph or one block.

**Validation feedback.** While building the step, two problems appeared in existing editor code and are fixed. A text block's field took a focus request meant for the empty line under a new block, so the caret stayed above the area. Text typed under a long table, picture or answer area that crossed a page lost every letter after the first until the next layout pass. A new block now appears on the sheet where its caret is.

**Developer checks.** The [answer-line tests](../../apps/dashboard/tests/features/Exams/freeLines.test.ts) cover insertion under the instruction, the 1–30 limits, moving an exercise down and back to the same paper, styles, moves across questions, deleting the instruction and the page rule. The [server tests](../../packages/server/tests/exams/ExamPaperWriting.test.ts) refuse out-of-range counts, unknown rulings, points and numbers, and count lines in the paper's budget. The [browser check](../../apps/dashboard/scripts/test-exam-free-lines.mjs) runs the plan's scenario in Chrome, plus page breaks across three sheets, reopen, print, delete with undo and the Arabic ruling. A signed-in check in the running dashboard used the visible buttons for the same scenario and printed the PDF.

### Step 6. Optional points

**Add** **+ Points** on an instruction or selected paragraph. Show the value beside the instruction and update the existing running total. Allow changing and removing it. Keep a fully unscored worksheet valid.

**Implementation.** Store one explicit mark allocation per selected instruction. Use the existing half-point and score-visibility rules. Sum guided question points and explicit free-writing points exactly once. The exam supplies the denominator. Typed text such as “(2 pts)” stays literal unless the author chooses to convert it. Do not automatically redistribute or infer marks. Update section totals, remaining points, summary, review and publish views together.

**Your check**

- [ ] On a paper with one question worth 3 points, type an instruction below it. Click **+ Points** in the writing row, then **+** once: the instruction shows **(2p)** at the end of its first line.
- [ ] Hover **La copie en bref**: 5 points are counted, against the exam's total.
- [ ] Use **−** to make it 1.5, then **X** to remove it. The count shows 4.5, then 3, and the label disappears.
- [ ] Give it 2 points again and print the copy and the answer key. Both show **(2p)** and **(3p)**. Hide per-question points and print both again: neither shows, and the count still says 5.
- [ ] Type “(2 pts)” at the end of another instruction. Nothing is counted. Click **Convertir (2 pts)**: the typed text goes, the instruction shows **(2p)**, and one undo brings the text back.

**What is added.** **+ Points** sits after **Lignes de réponse** in the writing row. It gives 1 point to the paragraph that holds the caret, or to the last paragraph of a selection. The button then becomes a points group: **−**, the value, **+** and **X**. The value moves by half a point, from 0.5 to the paper's point limit, and can be typed. The value is printed at the end of the paragraph's first line, in the part's language, wherever questions show their points. It is hidden wherever theirs are hidden. The Plan shows it on the text's row. The part heading, the summary, remaining points and the review all count it with the questions.

**Implementation.** Points are stored on the paragraph's layout entry, next to its alignment and indent, so they follow the paragraph. They stay with it when it is moved or when text is pasted into it. They stay with it when Enter is pressed at its start, and they are not copied to a new paragraph. The total adds question points and instruction points once each, rounded to half a point. Fitting a paper to its total and spreading a part's points change question points only. An instruction's points are subtracted first and never rescaled. A paper with no points anywhere is still a valid worksheet. The server takes the same rule: above 0, whole halves, at most the point limit, and only on text.

**Typed points.** Points typed as text, such as “(2 pts)”, “(1,5 point)”, “(2p)” or “(2 ن)”, count for nothing. When the cursor's instruction has such a mark and no points, **Convertir (2 pts)** appears beside **+ Points**. It removes the typed mark and the space before it, and gives the instruction those points. This is one undo step, and the cursor stays by the same words. Only a whole number of halves above 0 and within the limit is offered. When an instruction has two marks, the last one is offered.

**Limits.** A paragraph has one value; a selection over several paragraphs gives it to the last one.

**Developer checks.** The [points tests](../../apps/dashboard/tests/features/Exams/freePoints.test.ts) cover the caret paragraph, 2 + 3 = 5, then 1.5, then removal, a valid unscored worksheet, Enter, paste and moves, fitting and spreading without redistribution, the limits and typed marks in French and Arabic. The [server tests](../../packages/server/tests/exams/ExamPaperWriting.test.ts) accept half points on text and refuse 0, quarters and values over the limit. The [browser check](../../apps/dashboard/scripts/test-exam-free-points.mjs) adds, changes, types around, removes, undoes, converts typed points, hides, reopens and prints. A signed-in check in the running dashboard used the visible buttons for the plan's scenario. It printed the copy and the key with points shown and hidden, and converted a typed “(2 pts)”.

### Step 6b. Click anywhere and type

The first step toward an editor that feels like Word everywhere. A teacher no longer has to choose **Texte libre** to write: a click on the paper's empty space puts the cursor there. **Texte libre** stays for those who look for it.

**Your check**

- [ ] On a paper with two questions, click low on the empty sheet, under everything, and type. The text goes under the last question.
- [ ] Click in the margin between the two questions and type. The text goes between them.
- [ ] Click in the margin beside a line of text. The cursor goes on that line, at its start or end.
- [ ] Click a question: it opens as before, nothing is written.
- [ ] On a page whose next question starts the following page, click in the empty space under its last question and type. The text stays on that page.
- [ ] Check there is one bar. Click answer lines: their tools float under them and the page does not move.

**What is added.** Over the sheet's empty space the mouse shows a text cursor. A click there goes to the writing place nearest the click, above or below it: between two blocks, under the last one, or in a text. In a text it goes to the line clicked beside; above or below the text, to its start or end. A click on the paper's content keeps doing what it did: a question opens, the header opens its form, a picture or an answer area is chosen. A click with Shift, Ctrl or Alt is left to the browser. The paper's hints now say to click anywhere. The empty space under the last question of a page takes writing too, and the text starts on that page.

**One bar.** The writing tools are now part of the editor's single bar, as in Word: always there and greyed while the cursor is not in a text, so the bar never changes height. **Texte libre** and **Lignes de réponse** are no longer buttons in it; both stay in **Insérer**. Alignment opens from one button, and the paragraph's spacing, direction, moves and plain paste from **¶**. A narrower bar puts its zoom in **⋯** and stays one line. Text being typed has no box around it, only the caret. A chosen picture, table or answer area shows its tools in a small bar floating just under it, instead of a toolbar row that pushed the page down. On a phone, the writing tools keep their own row while typing.

**Limits.** A click far under the last line puts the cursor at the end, as a single click does in Word. It does not add empty lines down to the click (Word's double-click “click and type”). The cursor does not move from a text into a question with the arrow keys yet.

**Developer checks.** The [browser check](../../apps/dashboard/scripts/test-exam-click-write.mjs) clicks under everything, between two questions, beside a line and above a text, checks where each text is saved, that a question still opens and that a Shift-click writes nothing. A signed-in check in the running dashboard did the same on a class test.

### Step 7. Convert selected text into a guided question

**Add** **Transformer en question** to the selection menu. Start with short answers, multiple choice and operations. Keep all existing question types accessible through **+ Question**. Offer the local parser as an optional suggestion. Keep AI import available only through its explicit action.

**Implementation.** Show the exact selected text, proposed question, answer area and marks. Preserve unmatched words and surrounding paragraphs. Transfer existing marks and response lines once. Warn if existing formatting or media would be lost. Require confirmation before replacing the selection. Cancel changes nothing. One undo restores the original content, marks and selection. Preserve the current bank, review and partial-key checks.

**Your check.** Convert the calculation from Step 1 into **Opérations** between two ordinary paragraphs. Check the score and answer space, preview the pupil copy and answer key, undo and compare with the original. Repeat and save the guided question to the bank.

### Step 8. Page layout and navigation

**Add** current-page navigation, optional page thumbnails on wide screens, manual page breaks within free writing, and controls for keeping an instruction with its answer area. Extend **Plan** with headings and page locations. Keep phone editing readable with the keyboard open.

**Implementation.** Build on the automatic pagination delivered in Step 1. Reuse existing guided-question page breaks. Avoid duplicate blank sheets after a manual break. Keep automatic breaks derived from current content, font metrics and images. Compute the pupil and key layouts independently. Preview and print must use the same measured revision for each variant.

**Your check.** Prepare a four-page bilingual paper, move an exercise to a new page, edit earlier text and jump back to that exercise. Verify page numbers, header placement, image sizes and answer space in both PDFs.

## Checks for every change

### What stays working

- Keep [exam and assessment routing](../../apps/dashboard/src/features/Exams/paper/config/paperOwner.ts) and one shared builder. Keep the current permissions, selected academic year and ownership checks. A read-only user sees the paper without editing controls or autosave.
- Preserve the [exam service](../../packages/server/src/modules/exams/ExamPaperService.ts) behavior for authorized Planning sections and the [assessment service](../../packages/server/src/modules/assessments/AssessmentPaperService.ts) behavior for one record shared by its sections. Preserve draft and published copies. Opening, previewing or printing never publishes changes.
- Keep the main print button and Ctrl/Cmd+P on the pupil copy. Only **Imprimer le corrigé** prints answers. In tests, put a unique string in a guided answer and assert that it is absent from pupil output.
- Respect the existing Najm provider, settings, UI components, React Query hooks and workspace boundaries. Store domain data through `@sms/contracts`. Use the shared translation catalogs. No additional theme or language provider.
- On desktop and phone check keyboard access, visible focus, toolbar labels, touch targets, Arabic RTL, French LTR and mixed paragraphs. Keep core actions reachable without hover. Closing a panel restores the previous editing position.

### Developer verification

Use small, repeatable fixtures for ordinary text, mixed content and unchanged older papers. Include the no-parts starting state, a longer-than-one-page paragraph, text around a question, an existing published paper, and a paper shared across sections. Keep real school data out of automated browser tests.

For Step 1, add focused tests for ordering, empty checks, serialization, undo, paste, pagination and strict DTO validation. Check save and publish through both owners using test fixtures. Exercise typing and selection in the actual browser editor, including a save while typing, slow network, retry, navigating away and returning. Inspect a generated PDF. Add regression tests alongside each later feature.

Run the smallest relevant tests first. Use the applicable commands from the repository root.

```sh
bun test apps/dashboard/tests/features/Exams
bun test packages/server/tests/exams
bun test packages/contracts/tests
bun run i18n:check
bun run test:boundaries
bun run typecheck
bun run lint
bun run build
```

Run the translation check after changing keys, lint for meaningful TypeScript changes and the build for production behavior changes. Keep any required test-database checks separate. Do not run a database reset to validate writing.

### What you receive after each step

1. The feature in the current editor and the exact entry point to try it.
2. A brief list of what changed and what is still outside that step.
3. The manual exercise for that feature, the checks run, their results and any known limitation.
4. A space to record **Accepted** or **Needs changes**. A passing automated suite alone does not mark a step accepted.

If a change risks losing existing content, leaking an answer key or clipping printed work, fix it within that step. When reverting a feature that has already written data, preserve a reader for the saved content. Never silently flatten or delete it.

### Step 1 implementation notes

Open the paper for an exam or assessment. Start typing below the header on desktop, or tap the prompt on a phone. On an existing paper, click a gap or select a question and choose **Texte libre**. On narrow screens the same command is in **⋯**. Use **+ Question** in the middle of a paragraph to split it. The **Plan** panel lists free text in reading order.

Plain-text paste preserves paragraph breaks. Shift+Enter stores a line feed inside a paragraph. The shared limits allow 350 blocks, 60,000 characters and 1,200 explicit lines per paper, with a 16 MiB serialized request limit for papers with free text. Existing papers need no migration. New clients send an explicit empty array on removal and declare free-text support when publishing.

The [editor tests](../../apps/dashboard/tests/features/Exams/paperFreeText.test.ts) cover ordering, splitting, undo snapshots, reloading and pagination. The [server tests](../../packages/server/tests/exams/ExamPaperWriting.test.ts) cover validation, both owner services and shared exam targets using in-memory fixtures. Browser checks used the paper preview and autosave hook in Chrome with synthetic data and simulated saves. They covered desktop and touch input, French and Arabic, soft breaks, typing during a slow save, retrying a failed save, reopening, inserting a question in a gap, undo, redo, two-page pupil PDFs and a three-page Arabic read-only PDF. The signed-in workflow and physical printers remain for owner validation.

## Validation log

The project owner validates the work personally. Leave acceptance entries open until feedback is received.

| Step | Developer checks | Your decision | Feedback or follow-up |
| --- | --- | --- | --- |
| 1 · Free writing | 639 tests passed. Browser checks, translations, workspace boundaries, type checks, lint and the production build passed. | Continue to Step 2 | No separate acceptance result recorded. |
| 2 · Formatting | Initial checks passed. The new first-focus regression passed in development and production, along with 354 exam tests. A signed-in check on a blank paper typed, selected and used Ctrl+B, I and U with no click. | Continue to Step 3 | Owner recheck of initial focus remains open. The two open decisions follow Word; lists now go on counting past an interruption. |
| 3 · Word paste | Initial checks passed. After the spacing fix, 357 exam tests and the captured Word replay passed in development and production. A signed-in paste from desktop Word after the fix passed. | Awaiting owner decision | — |
| 4 · Tables and images | 483 exam tests, both browser checks and the signed-in Word table and picture check passed, after the resize-corner fix. | Awaiting owner decision | — |
| 5 · Answer space | 492 exam tests, the four browser checks and the signed-in check passed. Two existing caret and page bugs were fixed on the way. | Awaiting owner decision | — |
| 6 · Points | 505 exam tests, the five browser checks and the signed-in checks passed, with points shown and hidden in the copy and the key, and a typed “(2 pts)” converted. | Awaiting owner decision | — |
| 6b · Click to write | The new browser check, the other five, 505 exam tests and the signed-in check passed. | Awaiting owner decision | — |
| 7 · Question conversion | Pending | — | — |
| 8 · Page layout | Pending | — | — |
