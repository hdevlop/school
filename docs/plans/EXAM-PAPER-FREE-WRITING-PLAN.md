# Free writing in the current exam and assessment editor

Revised 2026-12-16 · **Écriture libre · الكتابة الحرة** · Step 1 implemented, awaiting owner validation

**Try Step 1 in the existing editor.** Open the current editor, type directly under the school header, paste an exercise, press Enter to continue, save, reopen and print. The whole task should work without choosing a question type.

**You validate each change in the existing editor.** After each step, the developer runs the relevant checks, gives you the short exercise below and records your feedback. Fix problems in that step before moving on. The next step starts when you accept the current one. There is no separate experimental page, preliminary migration project or external teacher trial.

[First change](#step-1-write-directly-on-the-paper) · [Later features](#remaining-steps) · [Checks for every change](#checks-for-every-change) · [Validation log](#validation-log)

## Delivery order

| Step | What you can do after this change | Status |
| --- | --- | --- |
| 1 | Write French or Arabic text anywhere in the paper flow, save it and print it | **Awaiting your validation** |
| 2 | Format a selection or paragraph with familiar Word controls | Planned |
| 3 | Paste from Word with supported formatting preserved | Planned |
| 4 | Insert and edit ordinary tables and pictures | Planned |
| 5 | Add and resize spaces for pupil answers | Planned |
| 6 | Give an instruction points without creating a guided question | Planned |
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

**Add** bold, italic, underline, title and paragraph styles, text size, alignment, line spacing, lists and an explicit paragraph direction override. Reuse the current style commands, selection tracking, school typography and shared controls. Expose **Sélection**, **Paragraphe** and **Toute la copie** clearly where relevant. Preserve Ctrl/Cmd+B, I and U.

**Implementation.** Extend free-text paragraphs with typed text runs and layout attributes, accepting the earlier string representation. Rebase marks during edits and support formatting across paragraph boundaries. Keep keyboard focus when a toolbar button is pressed. Apply identical styling in the print renderer. Evaluate a richer editing library only if a specific selection or history problem remains after testing the current tools.

**Your check.** Bold only the title, underline two words, right-align the Arabic paragraph and change the size of one selection. Undo, redo, reopen and print. Nothing outside the chosen range should change.

### Step 3. Paste formatted Word content

**Add** ordinary Ctrl/Cmd+V with supported formatting and **Coller sans mise en forme**. Preserve paragraphs, basic emphasis, headings, lists, direction, numbered instructions and closing lines. Continue supporting plain text when the source offers no formatting.

**Implementation.** Parse clipboard HTML in an inert environment and allow only supported structures and styles. Convert to typed document content. Discard scripts, hidden metadata, event handlers, external references and arbitrary styles. Never fetch remote resources. Keep paste local. Preserve Word's visible text and distinguish automatic numbering from literal numbers.

The existing `parsePastedPaper` can omit text before the first numbered item. Use it only for optional recognition in Step 7. Keep DOCX file import separate. Until Step 4 can represent a table or picture, show the limitation and offer to paste readable text or cancel. Never silently discard content. A single undo restores the replaced selection.

**Your check.** Paste an actual Word exercise containing an introductory sentence, a bold heading, Arabic text, numbered questions and “Bon courage !”. Compare it with the source. Try plain paste and undo. Check that unavailable formatting is explained before a lossy change.

### Step 4. Ordinary tables and images

**Add** **Insérer → Tableau** and **Insérer → Image** at the caret. Support editable rectangular cells, adding and deleting rows or columns, column alignment, inserting a picture, resizing it proportionally, moving it and removing it. Keep graded question tables and figures available separately.

**Implementation.** Extend the ordered blocks with typed table and image variants. Reuse the paper's image compression, PNG/JPEG/WebP validation, dimension and size limits. Count ordinary and guided images together. Extend Step 3 paste for simple tables and supported embedded pictures. Flag merged cells, unavailable pictures and unsupported floating objects. Split long tables at row boundaries and keep the header understandable on the next page. Preserve image aspect ratio and prevent clipping.

**Your check.** Paste a divisibility table, edit one value, add a row, insert a geometry diagram and resize it. Reopen and inspect the PDF. A picture exceeding the available space must be explained before insertion.

### Step 5. Answer space

**Add** a visible **Lignes de réponse** action. Insert three dotted lines below the current instruction by default. Allow 1–30 lines, the existing ruling choices and an optional empty writing box. Place the next caret below the answer area.

**Implementation.** Store answer space as its own typed block with a stable association to its instruction. Moving the instruction carries its answer area. Deleting the instruction alone keeps the lines independently editable. Never add question numbers or marks automatically. Keep the first writing line with the instruction on the printed page where possible.

**Your check.** Add three lines, change them to six, insert another instruction below, move the first exercise and print. Verify that the answer area follows the correct instruction and has room for handwriting.

### Step 6. Optional points

**Add** **+ Points** on an instruction or selected paragraph. Show the value beside the instruction and update the existing running total. Allow changing and removing it. Keep a fully unscored worksheet valid.

**Implementation.** Store one explicit mark allocation per selected instruction. Use the existing half-point and score-visibility rules. Sum guided question points and explicit free-writing points exactly once. The exam supplies the denominator. Typed text such as “(2 pts)” stays literal unless the author chooses to convert it. Do not automatically redistribute or infer marks. Update section totals, remaining points, summary, review and publish views together.

**Your check.** Add 2 points to free text and a guided question worth 3 points. Confirm the total is 5. Change the 2 to 1.5, then remove it. Check the pupil and key versions with per-question points hidden and shown.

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
| 1 · Free writing | 639 tests passed. Browser checks, translations, workspace boundaries, type checks, lint and the production build passed. | Pending | Try the [first exercise](#your-first-validation) before Step 2. |
| 2 · Formatting | Pending | — | — |
| 3 · Word paste | Pending | — | — |
| 4 · Tables and images | Pending | — | — |
| 5 · Answer space | Pending | — | — |
| 6 · Points | Pending | — | — |
| 7 · Question conversion | Pending | — | — |
| 8 · Page layout | Pending | — | — |
