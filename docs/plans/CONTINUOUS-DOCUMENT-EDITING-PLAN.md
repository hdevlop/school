# Continuous document editing for exams and assessments

**Proposed 29 December 2026, reviewed against the code the same day · F1, F2, F10a, F3, F12a, F4b, F4c and F4d built, F4a decided and F3 opened to teachers the same day, F5, F6, F7, F8 and F9 built 30 December, F10 and F12b built 31 December, [F13](#f13-open-a-word-file-as-word-does) built 1 January 2027 at the owner’s request. Only [F11](#f11-compare-and-repair-ai-suggestions-selectively), which is optional, is left.** This is the active work order for making the current School editor feel like writing in Word. Except for F1, F2, F10a, F4a, F3, F12a, F4b, F4c, F4d, F5, F6, F7, F8, F9, F10 and F12b, the steps below describe remaining work. The owner can try each delivery directly in the editor.

A teacher should be able to open a paper, click in a sentence, correct it, move down into the next exercise, paste a paragraph and print. They can do the entire task without opening question settings, choosing a type or using AI. If they want marks, a correction key or reusable questions, they can add them to what they already wrote.

## What the teacher sees

One A4 document, the existing ribbon and rulers, and a caret that moves through the body in reading order. A new paper opens ready for the first character. An existing paper keeps its layout. **Accueil** stays selected while writing. The teacher can switch to **Évaluation** when they need it. Keep the existing **Mode Focus**, phone writing view and print preview.

| Teacher action | Expected result |
| --- | --- |
| Click between two letters of a question or choice | The caret lands there on the first click. Typing changes those words. No form opens and the whole sentence stays unselected. |
| Click in a gap between exercises or below the last exercise and start typing | Show an insertion caret. Create a normal paragraph on the first keystroke. Moving away without typing leaves the document and its history unchanged. |
| Edit a heading, add a paragraph, drag across two exercises | The same text tools and selection feedback work throughout. Generated numbers and point labels have separate controls. |
| Type « Exercice 1 » and several lines in French, then « التمرين ٢ » in Arabic | Both passages remain ordinary, editable text. Direction and formatting belong to each paragraph. |
| Select a prompt and choose **Évaluation → Question** | Link the selected words to a question. Show a small points control in the margin while active. Preserve the text, style and position. |
| Choose **Retirer le statut de question** | Keep pupil-visible content, images and layout. Describe any marks and private answers that will be detached. Apply once with undo. |
| Open **Corrigé** with permission | Edit expected answers in place in the key. Returning to pupil view removes all private content from its output. |
| Print without setting up questions | Produce a clean pupil copy without editing hints. Preserve existing publishing, permission and scoring checks. |

Freedom applies to authored content in the document flow. A teacher can also position drawings with the existing object tools. School-owned facts, generated numbering, protected headers and page furniture retain dedicated controls. Clicking a dotted answer line should offer line and spacing controls. It should never expose a hidden answer.

## Delivery order

The rows are in the order to build. Step names stay fixed because other documents link to them, so some parts of F4, F10 and F12 come earlier than their number.

| Step | Teacher benefit | Dependency and owner |
| --- | --- | --- |
| [F1](#f1-move-through-existing-questions-with-the-keyboard) | **Built 2026-12-29.** Move between questions without another click, with typing saved as it goes | School first, current paper format |
| [F2](#f2-edit-the-words-the-teacher-sees) | **Built 2026-12-29.** Correct all visible question wording on the page, from the first click or with the arrows | School, build on F1 |
| [F10a](#f10a-refuse-a-save-that-would-overwrite-newer-work) | **Built 2026-12-29.** Never lose work to another tab or another teacher | School server and autosave, every paper, before F3 |
| [F4a](#f4a-trial-two-short-answers-as-ordinary-text) | **Decided 2026-12-29: prompts become ordinary text.** A trial that settles how F3 and F4 are built, nothing for a teacher to see yet | After F1, no change to stored data |
| [F3](#f3-make-editing-across-boundaries-predictable) | **Built 2026-12-29, [opened to teachers](#how-it-was-opened-to-teachers) the same day.** Select, format, paste and delete across boundaries | School and generic Najm selection support, after F2, F10a and F4a |
| [F12a](#f12a-keep-and-restore-versions) | **Built 2026-12-29.** Go back to an earlier copy of a paper | School migration, before F4b |
| [F4b](#f4b-short-answers-and-multiple-choice) | **Built 2026-12-29.** Make a question of ordinary text, and ordinary text of a question | School only, no change to stored data |
| [F4c](#f4c-the-other-question-families) | **Built 2026-12-29.** The same for the other question types | School only, no change to stored data |
| [F4d](#f4d-version-2-only-if-needed) | **Built 2026-12-29 as one optional field.** Keep a picture between two paragraphs of a question | Approved by the owner. School only, the paper stays version 1 |
| [F5](#f5-add-an-optional-évaluation-tab) | **Built 2026-12-30.** Reach school tools from one optional tab | School, and tabs of the host's own in najm-editor 0.5.9 |
| [F6](#f6-suggest-exercises-locally-while-preserving-the-writing) | **Built 2026-12-30.** Recognize exercises locally without rewriting them | School only, no change to stored data |
| [F7](#f7-edit-marks-where-they-appear) | **Built 2026-12-30.** Edit points in place and see reliable totals | F4b and F5, can proceed alongside F6 |
| [F8](#f8-insert-editable-question-templates-at-the-caret) | **Built 2026-12-30.** Insert editable question examples | F4b, F5 and scoring rules from F7 |
| [F9](#f9-open-word-files-as-editable-documents) | **Built 2026-12-30.** Import a Word paper and optionally add school features | F4b, F6 and F7 |
| [F10](#f10-protect-existing-papers-and-roll-out-gradually) | **Built 2026-12-31.** Reopen older papers and recover safely | F10a ships before F3. Run compatibility checks from F1. Gate F4d. Complete rollout here. |
| [F11](#f11-compare-and-repair-ai-suggestions-selectively) | Compare AI suggestions and correct one exercise at a time | Optional after F9 and F10 |
| [F12b](#f12b-compare-versions) | **Built 2026-12-31.** See what changed between versions | After F10, independent of AI |
| [F13](#f13-open-a-word-file-as-word-does) | **Built 2027-01-01.** Open a Word file at once, with no window and no AI | After F9 |

**Ship the keyboard improvement first.** F1 and each family in F2 can reach existing papers independently. Run the applicable F10 checks at every delivery. If F4d is built, hold its wider rollout until the full F10 recovery exercise passes.

**Decide with a trial, then build.** F4a shows whether a question's words can be ordinary document text in the current format. F3 builds selection on that answer and owns the position mapping. F4b and F4c extend the same mapping to attached questions, one family at a time. A new stored format is a last resort: about 60 School source files read the current structure of questions and writing.

## Current implementation

School and the read-only Najm reference both report `najm-editor@0.5.7`. Verify the pin again before development. The shared document view is already the default for both owners. The [shared editor plan](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md) records the integration and the [free-writing plan](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md) records earlier features.

| Existing code | What it means for this work |
| --- | --- |
| [toDocument.ts](../../apps/dashboard/src/features/Exams/paper/adapter/toDocument.ts) and [schoolExtensions.tsx](../../apps/dashboard/src/features/Exams/paper/adapter/schoolExtensions.tsx) | Free writing becomes native document blocks. A `school.question` extension references a question by ID. School still holds its words, choices and answers. |
| [PaperEditing.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperEditing.tsx) and [ExamPaperBuilder.tsx](../../apps/dashboard/src/features/Exams/paper/components/ExamPaperBuilder.tsx) | Inline editing, pointer placement, Tab within a question and some row commands already exist. `chooseOnSheet` can select a question with its panel closed. Reuse these paths. |
| [PaperDocument.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperDocument.tsx) and [places.ts](../../apps/dashboard/src/features/Exams/paper/adapter/places.ts) | `HostWords` shares character formatting with an active field. `focus(at)` can target a native document selection. A position inside a School prompt needs a field address as well. |
| [paperSpan.ts](../../apps/dashboard/src/features/Exams/paper/config/paperSpan.ts) and [Step 16](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-16-one-selection-across-the-paper) | Cross-block selection already handles whole questions. The missing case is a range beginning inside one field and ending inside another. |
| [usePaperDocument.ts](../../apps/dashboard/src/features/Exams/paper/adapter/usePaperDocument.ts), [applyDocumentChange.ts](../../apps/dashboard/src/features/Exams/paper/adapter/applyDocumentChange.ts) and [useExamPaperEditor.ts](../../apps/dashboard/src/features/Exams/paper/hooks/useExamPaperEditor.ts) | Keep one conversion path, School history and autosave. A focus change alone must never dirty a paper. The editor already keeps the `updatedAt` of its last save, but does not send it back. |

**Observed in the isolated builder on 29 December 2026, before F1,** a desktop paper in French with three short answers and a free paragraph:

| Action | Result today |
| --- | --- |
| Click in a prompt, or in the gap between two questions, and type | Works. The caret lands where the click fell and **Accueil** stays selected. |
| Down on the last line of a prompt | The caret goes to the end of the same prompt and stays there. |
| Right at the end of a prompt | The caret stays there. |
| Down from free text above a question | The caret passes over the question and stops in the gap under it. |
| Type in a prompt and wait 6 seconds | Nothing is saved until the field is left. The same typing in free text is saved. |
| Type in one prompt, click another, press Ctrl+Z, type | The change is undone, but the field closes and the next letters are lost. |

Under `apps/dashboard/src/features/Exams/paper/`, paths below are relative to that directory unless linked elsewhere.

## F1. Move through existing questions with the keyboard

**Built 2026-12-29, not pushed.** `components/paperArrows.ts` reads the sheet as it is drawn and tells where an arrow leaves a text and which text comes next. `PaperDocument` acts on it before the native editor does, so Najm needed no change. `EditableText` keeps a question's words, and the reading passage's, after a pause. `config/changedText.ts` tells where the caret goes after an undo. The checks are the `F1` ones of `test-exam-document.mjs` and `changedText.test.ts`.

What to know for the next steps:

- An arrow out of a question passes over the empty places, pictures and answer lines up to the next words. A click still puts the caret between two questions. After the last text, Down goes to the place to write under everything.
- Choices, table cells of a question, part titles and the reading passage joined the arrows with F2.
- Up and Down keep their column until another key or a click. Inside words that mix Arabic and Latin, the browser decides where the edge is.
- A field that is emptied is saved when it is left, because some rows disappear once empty.
- Checked in Chrome only. A real phone or tablet with a keyboard, and the owner's own trial, remain.

**First change for the coder.** Use the isolated builder in [test-exam-document.mjs](../../apps/dashboard/scripts/test-exam-document.mjs). Add a small structured paper with two adjacent short-answer prompts and a free paragraph. Add a test named `F1 crosses two prompts without opening settings`. Click midway into the first prompt, insert a character, move to its last visual line, press Down, type in the second, then press Up to return. Check the exact text, caret offsets, active field and closed panel. Run this case before changing the code: the Down transition is expected to fail as observed above. In the same change, make the script exit with an error when no check matches the name it is given. Today it prints `passed`.

1. Derive the ordered list of visible editable fields from the same paper order and rendering rules used for the sheet. F1 covers prompts, those of sub-questions included, and adjacent native text. Part titles, choices, rows and cells join the list in F2. Exclude hidden answers, placeholders, measurement copies and repeated page fragments. Deduplicate by logical field, keeping the visible fragment for placement.
2. Identify a target by owner, block ID, field name and character offset. Never save a page coordinate or use the displayed exercise number as an ID.
3. In `components/PaperEditing.tsx`, let the browser handle movement inside a field. At a collapsed caret on the first or last visual line, Up or Down should enter the previous or next field at the nearest horizontal position. At a visual text edge, Left or Right should continue in the correct direction for that line. Respect mixed-direction runs, wrapping, zoom, accents, Arabic combining marks and empty fields. Leave modified arrows, text selection and active IME composition alone.
4. Commit pending input once before moving. Reuse the existing field-opening path with a collapsed range and `panel: false`. For native text, reuse `PaperDocument` and its handle. Restore the caret after the target mounts, scroll only enough to reveal it, and keep typing focus on touch devices. Cancel pending moves on owner change or if the target disappears.
5. Test both directions between native text and a School field. Try School's own key handler around the editor first, as `PaperDocument` already does for Ctrl+A. If the native editor consumes a necessary boundary event, add a small generic callback in Najm and release it through the package process below. Ship the working School-to-School path separately. Keep F1 open until both directions pass.
6. Save while the teacher types in a question. Give the open field's words to the paper after a pause, without closing the field or moving the caret, on the same delays as free text (`AUTOSAVE_DELAY_MS`, `AUTOSAVE_MAX_WAIT_MS`). Hold it during IME composition. One stretch of typing stays one undo step. Escape still puts back the words the field opened with, saved or not.
7. Keep the caret through undo and redo. Ctrl+Z in a field with nothing typed since it opened takes back the last change of the paper and leaves a caret: in the field whose words changed, or where it was if the change is elsewhere. The next letters typed are kept.

**Done when** a teacher can correct consecutive prompts without a second click, including across a page break, and retrace the path in RTL. Words typed in a question reach the server while the caret is still in it. Movement alone creates no undo entry or save request. Undo after typing restores the last edit, and typing goes on without a click. Tab, Shift+Tab, Ctrl+Enter, keyboard access to the ribbon and explicit settings still work. F1 requires no change to stored data.

## F2. Edit the words the teacher sees

**Built 2026-12-29, not pushed.** Every authored word a pupil reads is typed where it prints, from the first click, except the drawn names listed under *What is not typed in place*. The arrows go through all of them, in reading order. With **Corrigé** on, the answers join both. The checks are the `F2` ones of `test-exam-document.mjs`, `changedText.test.ts` and `paperExercises.test.ts`.

### Inventory

Read from the sheet of one paper holding all 16 types, answer key hidden, then shown. "Before" is the state found when F2 began.

| Type | Printed words typed in place | Before F2 | Answers, typed with **Corrigé** on |
| --- | --- | --- | --- |
| `short_answer` | Prompt | Same | Expected answer (was a second click) |
| `writing` | Prompt | Same | Marking criteria (was a second click) |
| `fill_blank` | Prompt, the sentences around the blanks | Same | See below |
| `mark` | Prompt, sentences, words to mark | Same | The marked words, in the prompt |
| `mcq` | Prompt, choices | Same | The box is ticked |
| `true_false` | Prompt, statements | Same | The box is ticked |
| `reorder` | Prompt, sentences, in the mixed order they print | Same | The order itself |
| `matching` | Prompt, both columns | Same | The pairs, side by side |
| `transform` | Prompt, given words, the example's answer | Same | Each answer |
| `table` | Prompt, column titles, cells | Same | See below |
| `classify` | Prompt, column titles, the words of the bank | Titles needed a second click. The bank could not be typed in | The words in their columns (was a second click) |
| `operations` | Prompt, operations | Operations needed a second click | Results (was a second click) |
| `figure` | Prompt | Same | Marking criteria (was a second click) |
| `chart` | Prompt, bar names, and the values of a chart to draw | Names and values needed a second click | Expected answer (was a second click). The value of a bar to read shows once the question is chosen |
| `problem` | Prompt, its questions | Same | Each answer, the solution |
| `label` | Prompt | Same | Point names, expected answer (were a second click) |
| Part title, reading passage | All of it | Typed, but Ctrl+Z and the arrows did not reach them | None |

Before F2 the arrows reached the prompts alone. The four checks named « corrected from the first click » type in, undo, redo, save, reopen and compare the pupil copy with the key for each type.

### What is not typed in place

- **An answer inside a blank or a cell** (`{…}` in `fill_blank` and `table`) is one piece. It is deleted whole and typed again between braces, or set from the ribbon. It stays so: see [what F4c left](#f4c-the-other-question-families).
- **Moving a row, an answer or a sentence** had no control on the page. F4b and F4c added it.
- **Point names on a figure** are changed with the drawing tools. A chart's scale is worked out from its values.
- **Words set by the paper's language** (Vrai, Faux, Exemple, Opérations, Réponse, the line above the reading passage, part numerals) are not authored. The header opens the exam's details.
- **A class test's part title that was cleared** prints no heading, so it is typed again from the plan panel.

### What to know for the next steps

- `OpenedText` (`components/PaperEditing.tsx`) marks a text typed only while its question is chosen, so a click or an arrow finds it before that. A new renderer uses it for such a text.
- Up and Down go by the lines as drawn: what stands beside the text left is passed over. Left and Right go in reading order.
- Coming into another question, the first or last text is looked for once the question is chosen, because its rows can then stand in another order and its empty rows show.
- A bank word is typed as `bank:<row>:<column>` and kept in the cell it comes from. Correcting it does not show the answers. It takes no formatting, since the bank prints none.
- A part title is saved when it is left, not while it is typed.
- The floating tools of a figure or a table go away once what is left of their question on screen is shorter than they are. They used to cover the next question's words. The × that takes a row away now stands clear of the row's last letter.
- A click's place is taken as the mouse goes down. Choosing a question partly out of sight scrolls it, and the caret used to land at the end of its words.
- Checked in Chrome only, as F1.

### The work order

**Start with an inventory.** Much of this exists: prompts, choices, statements, list items, matching and transform pairs, table headings and cells, problem and operation rows, expected answers, chart bars and picture labels already change on the sheet, many of them with browser checks. For each type, list every printed text, whether it can be typed in place, whether arrows reach it and which check proves it. Then build only what is missing, and record the list in this section.

Extend `EditableText` and the existing question renderers. Add part titles, choices, rows and cells to the F1 order. Identify a row or choice by its own ID where it has one, and by a transient position otherwise. Keep the single click that places the caret. Preserve double-click word selection, drag selection, long-press, the current formatting tools and the active text selection when using the ribbon. A click on a number or object selects its controls. Opening a form is an explicit action.

| Question family in [the contract](../../packages/contracts/src/examPaper.ts) | Direct edit coverage |
| --- | --- |
| `short_answer`, `writing`, `fill_blank`, `mark` | Prompt, instructions and visible sentences. Preserve blanks, marked spans and answer space. |
| `mcq`, `true_false`, `reorder` | Choice text, statements and list items. Preserve the association between each item and its correction when moved. |
| `matching`, `transform`, `table`, `classify` | Both visible columns, row labels, headings and editable cells. Keep the key's matching and classification data private. |
| `operations`, `figure`, `chart`, `problem`, `label` | Expressions, captions, labels, axes and sub-questions. Keep equation, drawing, graph and image controls for object changes. |

Use `config/exerciseNames.ts` and `config/exerciseNumbering.ts` for authored titles, automatic numbers and sub-question letters. Preserve intentionally cleared titles. Support editable expected answers only in the authorized correction view. Keep advanced type, layout, bank and correction settings available from the existing panel.

**Done when** each of the 16 types has an edit, undo, redo, save, reopen and pupil/key comparison. Add tests for an empty choice, a reordered answer, replacing an image caption and changing a French word beside Arabic text. If a renderer lacks an editable field, record that gap against its type until covered.

## F3. Make editing across boundaries predictable

**Built 2026-12-29, not pushed.** In a short answer, the words of the question are ordinary document text: a selection starts in one question, ends in another, and is formatted, copied, replaced, deleted and undone as one. Teachers have it since [it was opened](#how-it-was-opened-to-teachers).

### Protections on every paper

- Typing, pasting or deleting text over whole questions asks first and names them. Cancelling changes nothing.
- Undo and redo bring back the selection as well as the words.

### The rules

| Edit | Result |
| --- | --- |
| A selection over two questions | A question only partly selected keeps its other words, its marks, its answer and its lines. Two questions never become one |
| Typing over it | The new words go in the first question, or in the second if nothing of the first remains |
| Whole questions inside it | The teacher is asked first, by the questions' names |
| A question chosen by its lines, then deleted or moved | Its words go with it. A message offers to undo a deletion |
| Backspace or Delete at the edge of a question | Chooses the question first. An empty line before it just goes |
| Copying part of a question | Pastes as words, never as a second question |
| A table put among the words | Stands after the question. A picture does too, unless the question has none: it is then its own (F4b) |
| Alignment, list or indent on a question's words | Refused with a message. In a paste, the words are kept without it |
| More than 2000 characters in a question | Refused, nothing changes |

These settle the five points F4a left to F3. The caret in a question's words now chooses the question, so **Points** and **Convertir** work, and what is inserted goes to the right place.

### How it was opened to teachers

Opened 29 December 2026, on `main`, not pushed. Every short answer without a picture beside a line is now drawn this way, on exams and assessments, and since F4b and F4c every other type but `fill_blank` and `mark`. **The way back:** `?words=school` in a paper's address draws School's fields as before, in production too. The paper stored is the same either way.

- One source for the look of a number, a letter, an exercise's name and the points: `config/questionHead.ts`, read by the sheet (`nativeCss`) and by the printed copy (`PAPER_CSS`).
- What worked in School's fields works in these words: a click on the number chooses the question, Escape goes back to its words, the arrows, Ctrl+Enter, Alt+arrows, the « à vérifier » bar, the hint of an empty name.
- The printed pupil copy is compared with the one made from School's fields, words and pages, on 6 papers.

**What a teacher may notice**

| Gesture | Before | Now |
| --- | --- | --- |
| Escape in the words of a short answer | Took back what was typed | Leaves the words as typed. Ctrl+Z takes them back |
| Ctrl+Z | A whole visit to the question | What was typed since the last pause, as in the rest of the document |
| Ctrl+A | The words of the question | The same, then the whole paper when pressed again |
| « 3 x 4 » typed | Shown as × on the sheet | Shown as typed, printed as × |
| End in a fraction | The end of the line | The end of the number the caret is in |

### Carried to later steps

- **Done in F4b and F4c:** the words of 14 of the 16 types. Rows, cells and answers are still taken whole in a selection, as are the two types F4c left and a question with a picture beside a line.
- **Not held yet:** alignment, lists and indents in a question's words. Another optional field, only if teachers ask for them.
- **Not tried:** a real phone, Safari, Firefox, and the full Najm browser suite, which its release needs.

### Where it is

- `adapter/nativeWords.ts`: which text belongs to which question, cutting and joining.
- `adapter/nativeEdits.ts`: the rules above (`settleNative`).
- `adapter/nativePrompts.ts`: draws the paper and takes each change back.
- `adapter/places.ts`: where a caret or a selection is in the paper.
- Checks: `scripts/test-exam-native-prompts.mjs` (94 checks, on an exam and an assessment, in halves with `PART=1/2` and `PART=2/2`), `nativePrompts.test.ts` and `places.test.ts`.

### The work order

Extend the shared selection and command path. Build on the representation chosen in [F4a](#f4a-trial-two-short-answers-as-ordinary-text), once [F10a](#f10a-refuse-a-save-that-would-overwrite-newer-work) protects saves. Start with two prompts, then a prompt and free writing, then rows and mixed objects. Keep one anchor and one moving end. For F3, only write operations that round-trip through the current paper format. Carry any missing cases into the matching F4b or F4c implementation and keep their acceptance tests open.

| Gesture | Behaviour |
| --- | --- |
| Enter or Shift+Enter | Enter inserts a paragraph in prose. Shift+Enter inserts a soft break. Enter in a choice adds a row. Enter on an empty final row exits to prose. Preserve list continuation and Ctrl+Enter to add a question when one is active. |
| Tab or Shift+Tab | Traverse choices or table cells in their existing order. Leave the final field predictably and retain normal keyboard access to the rest of the UI. |
| Backspace or Delete | Delete the selected characters. Join compatible prose at an edge. At a protected boundary first select or identify the object. Never silently merge two graded questions or discard a key. |
| Drag, Shift+click, Shift+arrow or touch selection | Extend both ways through individual words, across pages and mixed languages. Show one continuous selection. Keep pictures and diagrams whole, and retain rectangular table selections. |
| Format or type over a selection | Format just the selected words and show mixed styles correctly. Replace only the selected content. Keep unselected prefixes, suffixes, images and their formatting. |
| Cut, copy, paste or move | Validate the complete edit before changing anything. Copying to Word or another app exposes pupil-visible material only. Preserve authorized structured reuse inside School. A move retains IDs. A duplicate gets fresh IDs and remapped references. |
| Undo or redo | Restore text, attachments, metadata, selection and focus in one School history step for each compound action. Keep the existing grouping for ordinary typing. |

**Engineering sequence.** Add pure range tests before connecting pointer and keyboard input. Najm currently represents an extension as a whole object in a document range. Where F4a passed, prompts are native text blocks and Najm's own selection covers them. For the remaining widgets, or for prompts if it failed, define a generic way to enter or leave the object. Keep one selection store and let Najm handle document ranges. Build the position mapping here, for both reads and edits. F4b and F4c extend it.

**Done when** selecting from the middle of prompt A to the middle of prompt B can apply bold, copy, replace and undo precisely. Test reversed selections, word paste with formatting, rejected oversized paste, protected header and reading passage, an image between prompts, and deletion of an entire graded item. If replacing a range would remove grading data, identify the affected questions and provide a safe cancel path before irreversible loss.

## F4. Keep document content and attach school meaning

This is the largest step, so it ships in four parts. Each one can stop the next.

### F4a. Trial: two short answers as ordinary text

**Decided 2026-12-29: the words of a question become ordinary document text.** The stored format stays version 1. The trial code stays, for F3 to build on.

**How it is drawn.** A question is two blocks in place of one: its words as a native text, then the rest of it (picture, answer lines, key) as the School block it already was. A mark on the first paragraph of the words says a question begins there. The rest says which question. `adapter/nativePrompts.ts` draws the paper so (`toNativeDocument`) and takes each change back (`applyNativeChange`, over the existing `applyDocumentChange`). No answer enters the document. Najm needed no change.

**How to compare.** The trial read `?words=native`. Since F3 was opened, this is how every paper is drawn, and `?words=school` shows School's fields.

| Asked | Result |
| --- | --- |
| Open and save unchanged | The very same paper, for the 6 baseline papers, then for the same papers with every question's words treated as a short answer |
| An edited prompt keeps its looks, fractions, points, number, letter, picture | Yes. The same words typed today's way and this way give the same saved paper |
| Pupil copy, key, page breaks | Each question stands at the same place, within 0.35 mm, on 8 papers with and without the key: sub-questions, exercise names, no points, Arabic, a picture, a larger question, 14 questions over 3 pages |
| Print, DOCX export, question bank | Unchanged. They are made from the stored paper, not from the sheet. Not compared file by file |
| Arrows, selection, formatting, undo across two prompts | Yes, through Najm's own selection, with the mouse and the keys, each one undo step |

The checks are `scripts/test-exam-native-prompts.mjs` (22) and `tests/features/Exams/adapter/nativePrompts.test.ts`, on an exam, with typing repeated on an assessment. Chrome only, on a sheet the size of a computer's and of a phone's.

**What version 1 cannot hold in a prompt**

| Edit | Today, in the trial |
| --- | --- |
| Alignment, list, indent, paragraph spacing | Refused, with a message. Nothing is lost. A later optional field, if teachers ask |
| A table put inside the words | The words leave the question and become ordinary text around it. The question stays, empty |
| A picture beside one line of a prompt (`linePictures`) | Not drawn this way. The question stays a School field |
| Shift+Enter | Kept as a new line. A line and a paragraph are the same thing in a prompt |
| One text shared by several sub-questions | Not possible. Each question has words of its own |

A paragraph added inside a question is held: it is a new line of the prompt.

**What F3 had to settle.** Found by the trial, and settled in [F3](#f3-make-editing-across-boundaries-predictable):

- Deleting or typing from one prompt into the next joins them. The second question stays, with its marks and its answer. The first one's marks and answer go without a word.
- Backspace at the start of a prompt under free text sends its words into that text and leaves the question empty. It should select the question's number first, as Word does with a list.
- Deleting the answer lines alone removes the question and leaves its words as ordinary text.
- The caret in a prompt does not choose its question, so tools such as **Points** and **Convertir** stay off.
- `adapter/places.ts` does not know a prompt's words. From the code, a question or an equation inserted from there goes to the wrong place.

**For the drawing.** The number and the letter are drawn by School's style rules (`nativeCss`), which repeat those of `.q-head`. Najm's mark for points stands at the margin, so the same rules move it after the words. Settled when F3 was opened: both read `config/questionHead.ts`.

**Which types follow.** The same mapping suits any type whose prompt is plain words. The blanks of `fill_blank` and the marked words of `mark` stay School fields: see [F4c](#f4c-the-other-question-families).

**The work order**

Before F3, draw the prompts of two `short_answer` questions as native editable text followed by their answer area, behind a development switch. Version 1 stays the only stored paper and every edit maps back to it. Compare with the same paper today:

- opening and saving unchanged gives an identical paper. An edited prompt keeps its looks, fractions, points mark, number, sub-question letter and picture;
- pupil copy, key, page breaks, DOCX export and the question bank give the same result;
- arrows, selection, formatting and undo cross the two prompts through Najm's own selection.

**Done when** the result is written here with one decision: prompts become native text, or they stay School fields and F3 bridges them. List each edit version 1 could not hold, such as a paragraph added inside a question, a prompt split around a table, or a text shared by several sub-questions. Remove the trial code if the answer is no.

### F4b. Short answers and multiple choice

**Built 2026-12-29, not pushed.** Short answers and multiple choices, on exams and assessments. The stored paper stays version 1, with no new field.

| A teacher can | How |
| --- | --- |
| Make a question of selected text | **Convertir**, as before. The selection may now run over several texts, one picture and the answer lines after them |
| Make ordinary text of a question | **Détacher**, on the Question tab. Words, looks, picture, answers (each after a ☐) and lines stay in place. The points stay on the first line, so the total is the same. The correction goes, and a message says so and offers to undo |
| Write in a multiple choice as in a short answer | Its words are ordinary document text. A selection goes through them as in F3 |
| Move an answer | Alt+↑ and Alt+↓ in the answer, or two commands on the Question tab while it is typed in. The correction and the look follow it, by its ID |
| Put a picture in a question | Pasted or inserted among its words, it becomes the question's own, over its lines or its answers. It moves, is copied and is detached with it. A second one stands after the question |

**Refused, with a message:** converting a selection that holds a question, a table or a second picture; detaching a question with a shape, pictures beside its lines or picture answers.

**Rules of this section kept in version 1**

- The sub-questions of a detached question become questions of their own.
- The right answer taken away leaves none, and the question is listed as to check.
- A copy has IDs of its own, its correction included.
- Answers in the other script (« Rabat » under Arabic words) are detached one a line, from the question's side. On one line the page would show them in reverse.

**What version 1 could not hold.** A picture between two paragraphs of one question: it printed under all the words. [F4d](#f4d-version-2-only-if-needed) added the field that holds it, the same day.

**Carried to later steps**

- The answers of a multiple choice stay School's fields: a selection takes them whole. F4c kept them so.
- **Inclure dans la question**, for text beside a question: built with [F5](#f5-add-an-optional-évaluation-tab).
- Marking the correction as to review when the wording changes: left to the teacher with **À vérifier**, built in F5, so that a spelling fix does not flag every question.

**Where it is.** `config/detachQuestion.ts`, `gatheredSource` in `config/writingQuestion.ts`, `moveChoice` in `config/paperEdits.ts`, `withOwnPictures` in `adapter/nativePrompts.ts`. Checks: `detachQuestion.test.ts`, `nativePrompts.test.ts` and `scripts/test-exam-native-prompts.mjs`, which plays the whole sequence of *Done when* below for both types and both kinds of paper, then takes back and redoes each step. Chrome only, on the sizes of a computer and a phone.

**The work order**

After F3 and [F12a](#f12a-keep-and-restore-versions). Link selected text to a question and detach it, for short answers, then for an MCQ with stable choice IDs. Keep version 1 as the authoritative paper. Prove that opening, editing and saving preserves the original question, scoring and printed layouts.

### F4c. The other question families

**Built 2026-12-29, not pushed.** On exams and assessments. The stored paper stays version 1, with no new field.

| Family | Its words | Rows moved | Détacher |
| --- | --- | --- | --- |
| `short_answer`, `writing` | Document text | None | Yes |
| `fill_blank`, `mark` | School's field, see below | None | Yes, the blanks stay as lines |
| `mcq`, `true_false`, `reorder` | Document text | Answers, statements, sentences | Yes |
| `matching`, `transform`, `table`, `classify` | Document text | Pairs, rows, the words of the bank | Yes, as tables and lines of text |
| `operations`, `problem` | Document text | Operations, questions | Yes, with the room to answer |
| `figure`, `chart`, `label` | Document text | The bars of a chart | No: the page draws them, ordinary text cannot hold them |

**Moving a row.** Alt+↑ and Alt+↓ in it, or **Monter la ligne** and **Descendre la ligne** on the Question tab, which stays open for the next press. The correction and the looks go with it.

- What the pupils' copy prints mixed stays mixed the same way when rows move on the correction. On the copy itself, the arrows change the printed order alone.
- No row takes the place of a worked example, whose answer is printed. The answer boxes of a problem stay where they are.
- An order that would print every answer in its right place is refused, or mixed again by the page.

**Détacher.** What the pupils read stays in its place, mixed as the copy mixes it, and no answer is written anywhere. A line over a table or a picture stays on its page.

**What stays School's, and why**

- **The words of `fill_blank` and `mark`.** A blank has a printed width and an answer, a marked word is hidden from the pupils. The editor's text has no way to hold an object in a line. That would be a new feature of `najm-editor`. A selection takes these questions whole, as before F3.
- **Answers, rows and cells.** Each is a short text tied to its own correction. As document text they would gain a selection running through them, and could lose that tie.
- **Convertir** makes four types: short answer, multiple choice, operations and blanks. **Propriétés** then changes the type. Recognising the others in ordinary text is [F6](#f6-suggest-exercises-locally-while-preserving-the-writing).

**Where it is.** `NATIVE_TYPES` in `adapter/nativePrompts.ts`, `components/rowMoves.ts` over the edits of `config/paperEdits.ts`, `config/detachedRows.ts`. Checks: `rowMoves.test.ts`, `detachQuestion.test.ts` and `scripts/test-exam-native-prompts.mjs`: places on the page and printed copy against School's fields for each family, then an explanation, a picture, a copy, a move and Détacher for each type, all taken back and done again. Chrome only.

**The work order**

One family of the [F2 table](#f2-edit-the-words-the-teacher-sees) at a time, each shipped and checked by itself. A family that gains nothing from native text keeps its School widget.

### F4d. Version 2, only if needed

**Built 2026-12-29, not pushed, as one optional field.** The owner approved it. No version 2 was needed. `pictureLine` on a question is the paragraph its picture prints under when others follow. A paper without it is read, drawn and saved as before.

| A teacher can | How |
| --- | --- |
| Put a picture between two paragraphs of a question | Paste it, or use **Image** on the Insertion tab, with the caret in the paragraph it goes under |
| Move it a paragraph up or down | **Monter l'image** and **Descendre l'image**, on the Question tab |
| Make it wider | Pull its corner, as for any picture |
| Write around it | It stays between the same words while paragraphs are added, joined or taken away |
| Convert and detach with it | **Convertir** and **Détacher** leave it where it stands |

It works in the 14 types whose words are ordinary text and in the two that are School's fields, on exams and assessments. The pupils' copy, the correction and the Word file have the picture in the same place.

**Kept as it was.** One picture for each question. A « label » question keeps its picture with its points. Alignment, lists and indents in a question's words are still refused with a message.

**Not tried.** A real phone, Safari, Firefox, and a teacher. The recovery exercise was run in [F10](#f10-protect-existing-papers-and-roll-out-gradually). An older build of School does not know the field: it prints the picture under all the words and refuses to save the paper.

**Where it is.** `config/pictureLine.ts` holds the place and how it follows the words. `config/pictureSize.ts` reads a picture's shape from its file. `adapter/nativePrompts.ts` leaves its room in the sheet. Checks: `pictureLine.test.ts`, `detachQuestion.test.ts`, `paperDocx.test.ts`, `ExamPaperPictures.test.ts` and `scripts/test-exam-native-prompts.mjs`.

**The work order**

Start only when F4a–F4c have recorded a real teacher edit that version 1 loses. First try an optional field added to version 1, as earlier features did. If that cannot hold it, introduce a version 2 School paper for those drafts only, behind every [F10 safeguard](#f10-protect-existing-papers-and-roll-out-gradually). The owner approves this step before it begins.

### Ownership and position rules

The saved ownership below describes version 2. F4b and F4c follow it wherever version 1 can express it.

| Saved information | Single owner |
| --- | --- |
| Ordered paragraphs, styles, tables, images, figures, page layout and writing direction | The document body holds each authored word and asset once. |
| Exercises and questions | School records the stable ID, parent, type and references to the relevant blocks or text ranges. Allow several roles such as prompt, choice, answer space and caption. |
| Marks, numbering, correct choices, marking criteria, expected answers and review state | School metadata references the same IDs. Compute display numbers, totals, navigation and generated labels from this data. |
| Header and planning facts | Keep the current School ownership and permission rules. Derive the printable view from current facts and saved layout choices. |
| Rich widgets awaiting conversion | Preserve the original typed question as a School extension with one owner for its content. Keep its current editing and printing path until its native representation passes the same tests. |

For example, the SVT diagram prompt can point to paragraph `p17`, image `img4` and five answer rows. The 8 points belong to the exercise. Inserting a sentence before `p17` shifts where it prints. Linking and grading stay intact. Removing the link keeps the paragraph, diagram and rows visible.

**Position rules**

- Identify content by stable block and item IDs. For partial text, track start and end offsets and which side receives insertions at either boundary. Typing inside a prompt grows it. Starting a new paragraph after the last answer leaves the question. Offer **Inclure dans la question** for ambiguous material.
- Map positions through insert, split, join, cut, paste, move, replace, undo and redo in the same transaction. A line wrap or page break never changes membership. Resolve nested exercise and sub-question ranges explicitly. Reject overlapping unrelated questions with an actionable explanation.
- Moving a choice keeps its correction. Removing the correct choice clears its link and marks the key for review. A substantive wording change flags a linked answer for review without deleting it. Styling alone leaves the key untouched. Never attach an orphaned answer to a nearby sentence by text similarity.
- Preserve connected diagrams, labels and writing lines when moving or duplicating a question. Reuse `config/questionBelow.ts` for existing papers. If a selection cuts a relationship, offer to include the related object or keep it as ordinary content. Revalidate IDs on import and reuse.
- Keep document and School changes atomic. Validate all references, limits, allowed extensions, images, number ranges and grading links before accepting a change. Reject stale revisions with the local draft intact. Restore content, metadata and selection together on undo.

**Implementation boundary.** Keep the portable model and position mapping generic in `najm-editor`. Use plain, versioned School types through `@sms/contracts`. Keep [ExamPaperDto.ts](../../packages/server/src/modules/exams/ExamPaperDto.ts), [ExamPaperService.ts](../../packages/server/src/modules/exams/ExamPaperService.ts) and [AssessmentPaperService.ts](../../packages/server/src/modules/assessments/AssessmentPaperService.ts) aligned. Include downstream readers such as the question bank, reuse, publication, scoring, print and DOCX export. Never persist two editable copies of a prompt.

**Done when** a teacher can turn selected material into a question, insert an explanation and a picture between its paragraphs, move it, duplicate it, detach one copy and undo each action. Reload and compare the pupil and correction copies. Complete this sequence for short answers and MCQs in F4b, then for each family in F4c. F4d is built for the picture. A version 2 is recorded as not needed so far.

## F5. Add an optional Évaluation tab

Keep **Accueil** for writing and **Insertion** for general document objects. Add a stable **Évaluation** tab using the current two-row ribbon. Keep the active tab when the caret crosses question boundaries. A teacher who never chooses this tab can still prepare and print a complete paper.

**One tab for school tools.** A **Question** tab already shows while a question is selected. **Évaluation** replaces it, so that teachers never see two similar tabs. With no question selected it shows the groups below. With one selected it shows the present Question groups, in the order set by `GROUPS` in `components/DocumentPanel.tsx`, then the commands below that they do not already hold. Each command appears once. Remove the Question tab in the same delivery and update its browser checks.

| Group | Commands |
| --- | --- |
| Structure | Exercice, Question, Sous-question, Reconnaître |
| Réponses | Lignes, Cases à cocher, Tableau, Schéma |
| Barème | Points, Total, Afficher les points |
| Correction | Corrigé, Réponse attendue, À vérifier |
| Réutiliser | Modèles, Banque, Enregistrer la sélection |

Use `components/DocumentPanel.tsx` to bind the existing actions. The current `ExtensionTool.tab` accepts a fixed list (`home`, `insert`, `layout`, `review`, `selected`), so a permanent host tab needs a new API: add generic host tab registration in the shared package. Keep School labels and icons in School. Preserve the existing insertion shortcuts while teachers learn the new location.

Offer **Question** on a selected paragraph and **Propriétés** on a linked question. Place optional actions outside the printed text. Use visible focus and accessible names. On phones use a labelled **Évaluation** entry and a compact sheet. Closing it restores the selection. Keep actions reachable in Focus mode through **Outils** and Alt+F10.

**Done when** one keyboard-only path and one touch path can link, inspect and detach a selection. Escape restores the caret. Test French, Arabic, English and Spanish, RTL layout, folded groups and the visible tab panel. A generic Najm letter or invoice never displays School tools.

**Built 30 December 2026.** It follows the table above, with these choices:

| Point | What it does |
| --- | --- |
| Which tab is open | A click on a question's number, or on a block selected whole, opens **Évaluation**, and the tab before comes back afterwards. A tab the teacher chose stays, wherever the caret goes. The caret in a question's words leaves the tab as it is. |
| A question chosen | Its present groups in the order of `GROUPS`, then one last group, **Épreuve**, for the commands of the table it does not hold. On a small window that group is the first to fold. |
| Left out while a question is chosen | Cases à cocher, Inclure, Tableau, Schéma and Enregistrer la sélection, which act on ordinary writing. Lignes, where the question has none of its own. They stay in **Insertion** and **Accueil** where they already were. |
| **Question** | Turns the selected words into a question. With nothing selected it adds one at the caret. |
| **Propriétés** | The button that was « Type et présentation… », renamed. Nothing floats over the paper. |
| **Inclure dans la question** | The paragraphs selected beside a question join its words: under them after the question, over them before it. Looks and the picture's place are kept. Refused with a message: not beside a question, marks or a page break of their own, a fill-in or word-marking question, no room left. |
| **Cases à cocher** | A « ☐ » before each selected paragraph, or away when they all have one, in one step to undo. |
| **Afficher les points** | Works on a class test. On an exam it shows as on and cannot be changed, as before. |
| **À vérifier** | On the tab, goes to the next thing to check. On a chosen question, marks it to look at again, or takes the mark away. The mark is a new value of `review`, `marked`. The AI is never offered it. |

A wording change still does not mark the correction by itself: the teacher marks it. Marking it automatically would flag every spelling fix.

**Where it is.** `ASSESSMENT_TAB` in `adapter/schoolExtensions.tsx`, `PAPER_GROUPS` in `components/DocumentPanel.tsx`, `config/includeWriting.ts`. In the shared package, `ribbon.tabs` and `tab: 'host:<id>'`. Checks: `includeWriting.test.ts` and the F5 checks of `scripts/test-exam-native-prompts.mjs`: four languages at two widths, the keyboard alone, a finger alone in French and Arabic, and Mode Focus. The package checks that a ribbon given no tabs is as before. Chrome only, no real phone.

## F6. Suggest exercises locally while preserving the writing

Build on [writtenExercises.ts](../../apps/dashboard/src/features/Exams/paper/config/writtenExercises.ts) and [writingQuestion.ts](../../apps/dashboard/src/features/Exams/paper/config/writingQuestion.ts). Keep manual **Reconnaître**. Add optional local suggestions after a pause, paste or import. A suggestion is a quiet indicator beside the document. It never moves the caret, changes the text, sends a request or creates an undo entry.

1. Detect headings, question numbers, letters, checkboxes, answer lines and points in French and Arabic. Ignore already linked ranges and ambiguous math. Debounce work, inspect changed regions during typing and discard stale suggestions.
2. Highlight the exact source. Offer **Accepter**, **Modifier**, **Ignorer** and **Tout garder en texte**. Remember dismissals while the relevant text is unchanged. Allow suggestions to be turned off.
3. On acceptance, bind the existing content in place. Keep literal headings, tables, images and spacing. Prevent duplicate numbers, points and attachments. Preserve an exercise containing different task types. Group the accepted changes into one undo step.

**Done when** recognition works offline on a typed paper and a Word import. Dismissing all proposals leaves the saved paper unchanged. Running it twice creates no duplicates. Verify `x/2`, `س/٢`, dates, an ordinary numbered list, Arabic sub-questions and a mixed exercise.

**Built 30 December 2026.** After a pause in the typing, a small number beside the title says how many exercises were found. Nothing else shows until the teacher clicks it. A card then goes through them one at a time, with their words coloured on the paper.

| Point | What it does |
| --- | --- |
| What is one suggestion | An exercise with its questions, or questions that follow one another under no title. |
| What is not suggested | Numbered lines that ask for nothing: what to bring, a programme, dates. At least half of the questions must have a verb that asks, a question mark, marks, answers, blanks or room to answer. **Reconnaître** still shows everything it can read. |
| **Accepter** | Takes that exercise as **Reconnaître** would, in one step to undo. The rest stays as written, and the paper as it was is kept in its [versions](#f12a-keep-and-restore-versions). |
| Numbers | They begin again in each exercise when the writing does so, whichever exercise is accepted first. Questions already on the paper keep their numbers. If a written number would change, the card says so first. |
| **Modifier…** | Opens the window of **Reconnaître** with that exercise alone ticked. |
| **Ignorer**, **Tout garder en texte** | Saves nothing in the paper. The browser remembers a short code made from the exercise's title and first question, never the words. It is proposed again once one of those two changes, not when more is written under it. |
| **Ne plus proposer** | Turns suggestions off in this browser. The window of **Reconnaître** turns them on again. |
| Text changed since it was read | Not taken: it is read again and the teacher is told. |
| A question detached by the teacher | Not proposed back at once. |

**Speed.** Reading a paper took longer and longer as it grew, up to seconds for twelve exercises. It now takes about 0.1 s for those, once, after the typing stops. Typing in that paper was measured with suggestions on and off, with no difference.

**Limits.** An exercise inside a table's frame is found by **Reconnaître** only. An accepted heading keeps its words, but takes the paper's own look for titles, as before. What is put away is known to one browser only.

**Where it is.** `config/writingSuggestions.ts`, `config/suggestionStore.ts`, `hooks/useWritingSuggestions.ts`, `components/ExerciseSuggestions.tsx`, opened from `components/DocumentPanel.tsx`. Checks: `writingSuggestions.test.ts` and `scripts/test-exam-suggestions.mjs`, for an exam and an assessment, in French and Arabic, on a computer and a phone's size, with the keyboard alone and after a Word import. Chrome only, no real phone, no teacher yet. The [SVT paper](#svt-owner-walkthrough-with-the-original-word-paper) has not been tried.

## F7. Edit marks where they appear

Use the existing points fields, `config/scoreBox.ts` and scoring helpers. Clicking a linked mark opens a small numeric control. Enter commits, Escape cancels, and the caret returns to its place. Accept local decimal separators and Arabic digits within the existing limits. Keep incomplete input local. A typed « (2 pts) » remains prose until confirmed.

- Give each value one source. If a teacher links a literal score, update the displayed token in place. Keep the surrounding font, spacing and language. Hiding marks for pupils leaves scoring intact.
- Sum graded children once. Show a parent target separately from its computed subtotal. A missing value and an explicit zero are distinct. Warn about mismatches and offer a link to the affected exercise.
- Preserve separate section scales. Show French **20/20** and Arabic **10/10** separately for the SVT sample. Combining or rescaling requires an explicit preview, including rounding and the target total. Keep Planning constraints and server validation.
- The current MCQ has one `correctChoiceId`. Preserve several visible checkboxes in the paper. Never infer a single correct answer for « Je coche les bonnes réponses ». Where multiple correct answers are needed, add a validated multi-answer key, as an optional field of version 1, with scoring and export tests, or leave the correction unassigned and flagged.

**Done when** entering « 1,5 », moving a sub-question, deleting a scored question and undoing give the same totals in the ribbon, Plan, print, key and reopened paper. Verify a free-writing paper without linked marks still saves.

**Built 30 December 2026.** Clicking a mark on the paper opens a small field under it. « 1,5 », « 1.5 » and « ١٫٥ » are all read, here and in the other fields where marks are typed. Enter keeps the mark and Escape leaves it, with the caret back where it was. A press elsewhere keeps a mark that is complete and drops one that is not.

| Point | What it does |
| --- | --- |
| A question's mark | Changed where it prints. Left empty, it prints nothing and stays in **À vérifier**, and « (…p) » shows where to click for it, on the screen only. A typed 0 means worth nothing on purpose: it prints « (0p) » and is not flagged. |
| An exercise with sub-questions | Its mark is the sum of its sub-questions. A target can be set beside it: the target prints, only the sub-questions are counted, and **À vérifier** leads to the exercise while the two differ. |
| A part's title | Its mark sets the points planned for the part, shown beside what its questions add up to. |
| « (2 pts) » typed in an instruction | Stays text until **Points** is confirmed. It then counts where it is written, in its own look and digits, and is not printed a second time. The words are the one source: typing « 4 » over « 2 » makes it 4, and words that no longer give a mark are flagged. **Retirer** leaves them as text. |
| An exercise framed by a table | The marks in its heading were already counted. Clicking them changes the number there. |
| Marks hidden for pupils | Still counted. Marks the teacher wrote in the text are the teacher's words, and still print. |
| Parts with a score each | Told apart in the ribbon, the title, **Plan** and **À vérifier**: « Français 20/20 · النشاط العلمي 10/10 ». The first part is out of the exam's total. Another is out of its planned points, or of the score box written over it. |
| **Ajuster à 20**, one score for all parts | Shows each question before and after, which marks are rounded, and the total reached. Nothing changes until it is confirmed. Parts can also be put together with their marks unchanged. The total itself stays the exam's own. |
| Several right answers | A multiple choice can keep several. « Je coche les bonnes réponses » and its Arabic forms start that way from the first tick, so one answer is never chosen for the teacher. A paper brought in or converted with one answer marked for such a question keeps none, and the question is flagged. The key and the Word file show them all, and the pupils' copy none. |

**What is stored.** Optional fields of version 1, checked again by the server: `ungraded`, `planned` and `correctChoiceIds` on a question, `pointsWritten` on a paragraph. A paper without them reads and saves as before. A build older than this one does not know them, so going back to one loses what they say.

**Limits.** Marks go by quarter points since 31 December 2026, at the owner's request (`isPointStep`); the buttons and arrows still move by halves. Shares are as even as they can be, and keep to half points where quarters bring nothing (`unitsIn`). A 0 typed in a question's own form leaves the mark to give: one meant is typed on the paper or in **Plan**. The ribbon's points box belongs to najm-editor and does not read Arabic digits. Adjusting to the total changes the questions' marks, not those written in instructions, and the window says so when the total cannot be reached. Marks in an ordinary table's cell stay text, except in the heading of a framed exercise.

**Where it is.** `config/paperMarks.ts`, `config/writtenPoints.ts`, `components/markOnSheet.ts`, `components/MarkControl.tsx`, `components/RescaleDialog.tsx`, `components/useSectionLine.ts`, and the scoring rules in `config/examPaperModel.ts`. Checks: `paperMarks.test.ts`, `ExamPaperMarks.test.ts` and `scripts/test-exam-marks.mjs`, which follows the list above on a synthetic paper with the marks of the [SVT paper](#svt-owner-walkthrough-with-the-original-word-paper), at a computer's and a phone's size. Chrome only, no real phone, no teacher yet. The real SVT file has not been tried.

## F8. Insert editable question templates at the caret

Reuse `config/paperReuse.ts`, the question bank and the existing insertion commands. Offer the most common templates first, with small previews for a short answer, MCQ, true/false, blanks, matching, writing lines, a calculation, a table and a labelled diagram. Cover all F2 types through **Autres modèles**.

- A click inserts at the remembered caret or applies to compatible selected content. Focus the first editable words. Keep unused placeholder hints out of print, export and search.
- Preserve surrounding styles, lists, paragraph direction and any following answer space. Let teachers add, remove or reorder rows directly. Offer **Conserver comme texte** to remove the link safely.
- Reuse only authorized bank content. Give the copy its own IDs and assets. Never mutate the source template. Warn before replacing existing content or exceeding paper limits.

**Done when** inserting in the middle of a styled paragraph, editing the example, undoing and redoing preserve both halves. Test a saved selection containing an image, answer lines and a correction in another authorized paper.

**Built 30 December 2026.** **Question** opens the same window, now in a teacher's order. Nine templates come first: short answer, multiple choice, true or false, blanks, matching, writing lines, operations, table and labelled picture. The seven others follow under **Autres modèles**, the mathematics ones ahead on a mathematics paper.

| Point | What it does |
| --- | --- |
| At the caret | The paragraph is cut in two and both halves keep their look, alignment and direction. The answer lines after it stay where they were. One undo takes the template back. |
| At a paragraph's edge | No blank line is left beside the question. An empty paragraph gives it its place, and the page it began. |
| Beside « (2 pts) » | Marks written in the instruction are never cut in two, and stay with the words that give them. Before, those points could be lost. |
| Words selected | They become the instruction of the template chosen, any of the sixteen, seen in the preview first. Answers « a) b) » and sums are read when the template is made of them, and the answer lines after the words are the question's when it has lines. Cancelling changes nothing. |
| A selection no question can hold | It stays. The question goes after it. |
| **Conserver comme texte** | The new name of the action that makes a question ordinary text again. |
| From the bank | As before: copies with their own ids, between two paragraphs, whole or not at all. The saved original does not change. The server gives a teacher their own entries and those colleagues share. |

**Limits.** A figure, a chart and a labelled picture are drawn by the page and still cannot be kept as text. The preview of selected words does not show a template's empty rows. Bank entries go between paragraphs, not into the middle of one.

**Where it is.** `components/QuestionTypesDialog.tsx`, `components/ConvertQuestionDialog.tsx`, `config/writingQuestion.ts` and the cut itself in `config/paperFreeText.ts`. Checks: `questionTemplates.test.ts`, which also exports and searches each unfilled template to prove its hints stay out, and `scripts/test-exam-templates.mjs`, which follows the list above, with a phone's size and Arabic. Chrome only, no real phone, no teacher yet.

## F9. Open Word files as editable documents

> Since [F13](#f13-open-a-word-file-as-word-does), a file opened from **Fichier** or dropped on the paper shows no window. The window described here is for **Insertion › Texte d’un fichier Word**, which puts a file’s text into the paper being written.

Keep the current local Word reader and preview. Extend [WordImportDialog.tsx](../../apps/dashboard/src/features/Exams/paper/components/WordImportDialog.tsx), `config/docxWriting.ts`, `config/paperImportWord.ts` and `config/paperDocx.ts`. Keep shared Word operations in `najm-editor/docx` where they already exist.

1. **Open locally.** Show the paper with the available Word or School header choices and clear warnings for unsupported layout. Default to editable content. Ask before replacing a populated paper. Preview and cancellation must leave the draft unchanged.
2. **Preserve the source.** Keep authored runs, mixed directions, tables, drawings, equations, page starts and picture relationships. Associate captions and label rows by source position and structure. Preserve original image data where supported. Flag any simplified object or layout. Never silently drop an exercise, redraw a diagram with AI or guess an image from nearby text.
3. **Offer school features.** Allow **Garder le document** or **Repérer les exercices**. Run F6 on the imported document locally. Review the exact ranges and F7 score groups. Skipping recognition leaves every imported word editable. An import and a later recognition are separately undoable.
4. **Compare.** Check the source Word PDF, editor preview, saved and reopened paper, pupil PDF and exported DOCX. Compare content and associations first, then pagination, spacing and object placement with the same fonts and paper size. Record each unsupported difference.

**Done when** [the SVT walkthrough](#svt-owner-walkthrough-with-the-original-word-paper) passes both directly after import and after optional recognition. The direct path works with AI unavailable. Retain the existing [W7 samples](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md#w7--word-papers-in-school) and confirm that rejected files, failed image decoding and cancelled imports preserve the original paper.

**Built 30 December 2026.** The import window asks one new thing, **Après l'import**: **Garder le document**, chosen from the start, or **Repérer les exercices**, which opens F6's review on the imported paper. Neither uses AI, and the import and the recognition are undone apart.

| Point | What it does |
| --- | --- |
| A passage beside its picture | A text longer than a table cell holds now stays beside its picture, one paragraph under the other. Before, it was flattened with the picture under it. |
| Exercises that name themselves | « Exercice 1 : Je complète » with one task becomes one question under that very heading, in its colour. Before, a dotted « I. » or a second « 1 Je complète (3p) » repeated its name and its marks. |
| Exercises of several numbered questions | A part each, as before, with no « I. » before « Exercice 1 ». |
| A French paper, then an Arabic one | The Arabic exercises begin again at 1 and become a part of their own, with their own score. F7's question « Une note ou plusieurs ? » is asked in the review. |
| Out of their frame | Questions under a drawing come out too. In a frame of one column a picture goes with its question instead of holding the others in the frame. |
| The review's preview | It shows the pages that will print. |
| Arabic on a French paper | On the sheet, letters and numbers now stand at the right and marks say « ن », as they already did in print. |
| Tables in an Arabic part | The exported Word file no longer swaps their columns. The older preview and an import at the caret follow the same rule: a table runs the paper's way. |

**The SVT walkthrough**, on the owner's untouched file, kept outside Git: two pages in Word, in the editor and in print, before and after recognition. The marks found are 3, 3, 3, 3, 8 and 4 (1, 1, 2), 6. The four choices, both statements, the checkbox row with its sentence, the diagram with its five answers, the Arabic illustration beside its passage, the identification row and the classification table are all there. The clicks, the typing and the arrows were checked on an invented paper of the same shapes. Twenty-eight other Word papers were read again without a refusal.

**What still differs from Word.**

- Corrected 31 December: the exported file of a paper *kept as a document* took three pages in Word instead of two, the school's header being taller there. The real SVT paper now takes two and the CM2 one three, as their originals do, before and after recognition. Counted in Word with the test header, not with a school's own.
- The cells to fill in the classification table are green, as the frame around them; Word leaves them white. Segoe UI Symbol is replaced, which the window says.
- One paragraph longer than a cell holds still goes above its picture. Nothing of it is lost and the window says so.
- Taking exercises out of their frames removes the frames. F6's automatic suggestions still leave framed exercises alone: only **Reconnaître** and **Repérer les exercices** read them.
- « La malnutrition est due… » stays a sentence under exercise 4, whose three points are on its checkboxes.
- **To fix in najm-editor:** when a question goes to the next page with a tall picture or table under it, the heading of its part stays behind, alone at the foot of the page. `dealPages` carries one heading over, not two in a row. Seen on the owner's CM2 paper, exercise 5.

**Corrected 31 December 2026, after the owner's review of four of their own files** (two CE6 papers, the correction of one, a CE6 paper and an Éveil paper of three pages each). Recognition used to redraw a paper in School's look, which took five pages for three and lost its dotted lines.

| Point | What it does |
| --- | --- |
| The look written in Word | A recognised paper keeps its numbers « 1) », its exercises' names underlined on no band, its light instructions, and the line or the colour round a heading. « 1) comme écrit » is also one of the paper's number styles. |
| Dotted lines | The first line to answer on begins after the question's last word, as a tab draws it in Word, and the lines after it are counted. |
| Pages | A tight file makes a tight paper: three pages stay three on import, after recognition, in print and in the Word copy imported again, with School's header or Word's. A picture and the row under it stay on one page. A page never prints on two sheets. |
| Marks | Quarter points are read, shared and printed. A question no longer gets 0 because half points ran out. |
| A correction | A Word file that is itself a correction is told so, and is not printed as the pupils' copy without asking. |
| A paper the editor cannot open | Is never saved. |

**After the owner's second review, the same day.**

- A correction is still told as one once « Corrigé » is an exercise's title or opens a question's words: printing the pupils' copy and its Word file ask first (`paperCorrection`).
- ↑ and ↓ take marks to the next half point, never past it, in the fields and on the ribbon (`nextStep`).
- A line with a dotted tab is as tall as its line spacing says. It was 2 mm taller, which sent the pupils' paper to a fourth page on Word's own page settings. Corrected in School's styles (`BLOCK_CSS`, `.ne-tab`); it belongs in najm-editor at its next release.
- Marks the file does not give for each question, and that School can only share unevenly (1 point among 3), say « part inégale, à vérifier » in the review, with a line to compare them with the correction. School does not read the separate correction file.

**Limits.** An ordinary picture has no « keep with the next paragraph » in najm-editor: on another paper, a picture at the foot of a page may still be parted from the row under it. Exercise titles and numbers take the font most of the file's words are in; a file that mixes fonts evenly keeps the paper's own. Pages were counted in School and in Word itself (three for each of the four files, as the originals) under a test header, not under a school's own. Checks: `writtenLook.test.ts`, and `testExam` and `testFilled` in `scripts/test-exam-word-import.mjs` on invented papers; the same script takes a folder of private files.

**Where it is.** `config/docxWriting.ts`, `config/writtenExercises.ts`, `config/exerciseNames.ts`, `scoreSections` in `config/examPaperModel.ts`, `components/ScoringChoice.tsx` and `components/WrittenExercisesDialog.tsx`. Checks: `wordFramedPaper.test.ts` on an invented paper (`tests/features/Exams/word/framedPaper.ts`), and `scripts/test-exam-word-open.mjs`: both choices, editing and arrows before and after, print, Word copy, both undos, reopening, a cancelled import, two refused files, a picture that cannot be read, and a phone's size in French and Arabic. The four private W7 originals pass `test-exam-word-files.mjs` with the final code, and the SVT paper was taken through both choices again. Chrome only, no real phone, no teacher yet.

## F10. Protect existing papers and roll out gradually

### F10a. Refuse a save that would overwrite newer work

Ship this before F3, for every paper. Until this step both paper services saved by ID alone, so two tabs or two teachers could silently erase each other's work.

- Send the `updatedAt` the draft was opened or last saved with. Compare it inside the database update itself, for exams and assessments. A Planning paper saved to several sections must match in all of them, or none is written.
- On a mismatch, answer 409 with a catalog message in four languages. Stop autosave, keep the teacher's draft and undo steps, and offer to see the newer copy, keep a copy of their own, or replace it knowingly. Never merge or reload by itself.
- The editor's own saves follow one another without a false conflict, publishing and a retry after a lost response included.
- A page opened before the release sends no revision. Accept its saves for one release, then refuse them with the existing reload message.

**Done when** two tabs, two accounts and two sections of one Planning exam each show the conflict, and neither text is lost.

**Built 2026-12-29, not pushed.**

- **Server.** `packages/server/src/modules/exams/paperRevision.ts` holds the rule for both owners. A save or a publishing locks every target's row, compares and writes in one transaction, so of two sent together one is refused. A section without a paper is written along; a paper deleted meanwhile is not brought back. Each save's time is later than the one it replaces.
- **Editor.** `useExamPaperEditor` sends the save it came from. On a refusal it reads what is newer (`config/paperConflict.ts`): its own save whose answer was lost, or the same words published or saved again, is taken quietly. Anything else stops the autosave and opens `PaperConflictDialog`, where the teacher sees the newer copy (by section, when sections were saved apart), keeps theirs as a private template, takes the newer one (Ctrl+Z gives theirs back) or replaces it.
- **Leaving without choosing.** The draft is kept in the browser for that account and offered at the next opening, for 14 days. A draft too large for the browser's storage is not kept; closing the tab still asks first.
- **Opening.** The builder now waits for the server's paper instead of starting from the copy the tab kept for a few minutes, and a refresh that fails no longer closes it.
- **Pages opened before the release** are still saved. **To do in the release after:** make `updatedAt` required in `ExamPaperDto.ts` and refuse a missing one with `paperReload`.

Checks: the nine `F10a` checks of `test-exam-document.mjs`, `PaperRevision.test.ts`, `paperConflict.test.ts` and, on the local PostgreSQL fixture, `bun run test:history:exam-papers:transport`.

### Compatibility and rollout

Compatibility starts with F1. Use [PAPER_OWNERS](../../apps/dashboard/src/features/Exams/paper/config/paperOwner.ts) for exams and assessments. Exercise both paths for every change involving persistence, permissions or output.

| When | Required evidence |
| --- | --- |
| F1–F3 | Record a version 1 paper before editing. Opening, navigating and closing it changes nothing. A single edit changes only its intended content. Check existing drafts, published papers, read-only views and both pupil and key output. |
| F4a–F4c | The stored format stays version 1. A version is kept through F12a before the first edit of a question drawn the new way. Compare pupil and key output with the prior build. |
| Before F4d, if it is built | Add narrow, validated readers before enabling writes. Round-trip representative papers from every question family. Test old-client save attempts, stale drafts, pending local changes and a failed conversion. Back up the original when conversion is needed. |
| F4d, and F5–F9 on its papers | Start with test drafts. Convert only on an intentional edit requiring the new format. Keep unsupported content unchanged. Verify every owner, publication path, bank selection and export. Keep published snapshots intact. |
| Wider release | Rehearse recovery using the prior compatible build and original snapshot. Enable new writes progressively. Keep a switch to pause them if checks fail. |

- Keep one draft saver, one history and the current owner-scoped document identity. Preserve `config/paperUndoStore.ts` recovery. Extend the F10a check to new-format writes. Prevent older clients from overwriting content they cannot read.
- Keep year, ownership, planning targets, held-paper rules, `withExamFacts` and publication behaviour. Revalidate permissions on each server operation. Save linked section targets consistently. Reading an old paper alone never migrates it.
- Route audience rendering through [toOutput.ts](../../apps/dashboard/src/features/Exams/paper/adapter/toOutput.ts). Verify pupil HTML, clipboard, search, accessibility text, PDF and DOCX contain no private corrections or hidden answer markers. Verify the authorized key separately.
- Restrict `?editor=old` to compatible papers. A rollback must leave newer drafts recoverable with a capable reader. Never downgrade by discarding unsupported content. Pause rollout for lost text, broken IDs, wrong totals, crossed owners, leaked answers, overwritten publications or missing printed material.

**Done when** old and new drafts survive save, reload, failed save, retry, concurrent change, print and publication under both owners. Demonstrate rollback without losing a new-format edit. Record any remaining legacy widgets and their exact limitations before retiring any existing path.

**Built 31 December 2026.** The stored format is still version 1. Since the build now online it gained seven optional pieces, and everything below follows from them: marks read from the words (`pointsWritten`), a picture between two paragraphs (`pictureLine`), several right answers (`correctChoiceIds`), a question without marks (`ungraded`), the marks planned for a head question (`planned`), a question marked by hand to look at again (`marked`), and the score a part is in where each has its own (`scoreGroup`), written only once the headings no longer tell it: a heading changed or an exercise moved never moves marks. `examPaperReads.ts` in `packages/contracts` names them.

| Point | What it does |
| --- | --- |
| A page too old for its paper | Each page says how much of the format it reads (`reads`). The server refuses its save, its publishing and the version it would keep when the stored paper holds more, and writes nothing. A page from before this step says nothing and counts as the oldest. |
| What the teacher sees | « Cette page est trop ancienne pour cette copie. Rechargez-la pour continuer. », with a **Recharger** button. The unsaved text is offered back once the page is loaded again. When this device cannot keep it, the page is not loaded again and says so. |
| The switch | `EXAM_PAPER_NEW_EDITING=off` on the server, then a restart. A paper that has none of the pieces gains none, except `scoreGroup`, without which changing a heading would change the marks; one that has some keeps them, can gain more and is edited as usual. Questions' words are School's own fields again. It is on unless set, for each school apart, so one school can start before the others. |
| Older papers | Opening, moving through and closing one sends nothing. An edit changes its own words and nothing else. |

**Rolling back, rehearsed.** `scripts/rehearse-exam-rollback.mjs <folder of the earlier build>` writes papers with this build, opens and types in them with the earlier build's own page over its own save rules, then opens and edits them with this build again. Run against the build now online, for exams and assessments:

| Paper | In the build now online | Afterwards |
| --- | --- | --- |
| None of the pieces | Opens and saves | Whole |
| `pointsWritten` | Says it cannot be shown, saves nothing | Whole |
| `pictureLine`, `correctChoiceIds`, `ungraded`, `planned` | Opens, its saves are refused | Whole |
| `marked` | Opens and saves | The question is still to look at, for the general reason |

`scoreGroup` came after this rehearsal and was not in it. So a rollback loses no text, but a paper that gained one of the first five pieces cannot be changed until the newer build is back. To keep that way out open during a release, start with the switch off and turn it on once the release holds. Of the 53 papers of the development database, none has any of the pieces yet, and all open unchanged.

**What the switch does not do.** It applies from a page's next opening: the server does not refuse the pieces from a page already open. While it is off, an AI import that brings several right answers, or exercises recognised with their written marks, is refused whole, with a message, and the paper stays as it was.

**`?editor=old` stays open to every paper.** It draws, keeps and saves the seven pieces, so no paper needs to be kept from it. The check types in a paper holding all of them; a piece added later must be given a sample there or the code does not compile.

**Still School's own, not yet the document's.**

| Part | Limit |
| --- | --- |
| Words of `fill_blank` and `mark` questions | Fields of their own: a selection takes them whole |
| Rows, cells, choices and answers of every question | Edited in their own fields: a selection that passes over them takes them whole |
| Questions with a picture beside one line of their words (`linePictures`) | Their words stay fields of their own, as above |
| `?editor=old` and `?words=school` | Kept as ways back. Retire them only after a release has held with teachers |

**For the release after this one.** F10a's last point, a save that must name the copy it replaces, is still to do: pages opened before that build must be gone first, and nothing has been released since.

Checks: `scripts/test-exam-rollout.mjs` takes an older paper and one with every piece through saving, a failed save, a lost answer, a newer copy, printing and publishing, for both owners, then the outdated page, the switch, `?editor=old` and the pupils' side of a paper with every kind of answer. `rollout.test.ts` does the same for the drawing, the clipboard and the Word file, pupils' and key. `examPaperReads.test.ts`, `ServerEnv.test.ts` and, on PostgreSQL, `ExamPaperConflictTransport.test.ts` cover the refusal. Chrome only: no real phone, Safari, Firefox or teacher yet.

## F11. Compare and repair AI suggestions selectively

Two improvements to AI conversion: compare each proposal with the teacher's original, and correct or read again one exercise without touching the others. The existing [AI dialog](../../apps/dashboard/src/features/Exams/paper/components/AiConvertDialog.tsx) already supports preview, choosing items and score options. Extend that workflow with precise comparison and targeted correction.

1. Show **Original** and **Proposition** at the same exercise, with a toggle on small screens. Surface changed text, moved or missing images, direction, choices, points and ambiguous associations. If a reliable comparison is unavailable, show both versions and mark the item for review.
2. Keep source images and diagrams linked to their original IDs. Use `config/paperConvert.ts` and `config/convertDrawings.ts` to reconcile proposals. Reject unknown media references and preserve unmatched material in its original location.
3. Offer **Tel quel**, **Appliquer**, **Corriger** and **Relire cet exercice**. Reprocess only the selected material using the authorized AI path. Preserve previous acceptances and manual edits elsewhere. Validate the result and source revision before applying. Cancel, timeout or stale responses leave the current draft intact.
4. Use deterministic recorded responses in tests. Cover omissions, duplicate choices, missing images, wrong language, altered numbers and reordering. Keep sensitive or private fixtures out of source control and external services.

**Done when** repairing only SVT exercise 4 leaves the other six exercises, both diagrams and both score groups unchanged. The teacher can dismiss every proposal, complete the paper locally, or undo one accepted batch.

## F12. Restore earlier versions

This is [Step 20](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-20-versions). It adds durable server history alongside current local undo, in two parts: F12a before F4b, as the way back if a change goes wrong, and F12b at the end. Keep [Step 21, Focus mode](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-21-full-screen-writing) as a regression check.

### F12a. Keep and restore versions

**Built 29 December 2026, for exams and assessments.** **Fichier → Historique des versions** lists the earlier copies of a paper, shows the pages of each and restores one. It works on a phone and in Arabic.

| A copy is kept | When |
| --- | --- |
| Before work resumes | Another person writes, or the paper was left for 30 minutes. Also once an hour during long work. |
| Saved by hand | **Ctrl+S**. Saving again within 10 minutes replaces the same person's last copy. If someone else saved in between, their copy is not kept as yours: the F10a question opens. |
| Published | At each publication. These are never removed. A copy published before this step enters the history when the next publication replaces it. |
| Before a replacement | Import, template, conversion, restoration, or « Remplacer par la mienne » over someone else's save |

- Autosaves keep nothing, blank papers are never kept, and a copy equal to the last one is not kept twice.
- When Ctrl+S saves the paper but its version is not kept, the page says so and offers **Réessayer**.
- Restoring is an ordinary change of the page. It can be undone, the copy it replaces is kept, and a newer save elsewhere raises the F10a question. The published copy does not change.
- A Planning paper has one history for all its sections, and the window names them before restoring. When the sections held different papers, each one's paper is kept.
- Only someone who may edit the paper sees its history (`update:exam-papers`). A copy may hold what was taken out, and the answers. The secretary, who prints, cannot see it.
- Deleting the paper, or the exam or assessment, removes its versions. A picture goes with the last version that shows it.

**Corrected 30 December 2026 after a review:** a version by hand could be another person's save, a publication from before this step was lost at the next one, and a version not kept was not said.

**Space.** Measured on the 32 papers written on in the development database: a version takes 3.6 KB on average and 6 KB at most, without its pictures. Kept whole, it would take 194 KB. Each picture is kept once, 43 KB on average.

**Checked.** Expired permission, a save made elsewhere, a refused restore, shared pictures, the 21st version and an older published one: `PaperVersions.test.ts`, `ExamPaperVersionsTransport.test.ts` and the `F12a` checks of `scripts/test-exam-document.mjs`. Backup and restore, including a backup made before this step: `bun run test:backup:db`.

**Where it is.** Migration `0178_exam_paper_versions.sql`, `PaperVersionService.ts` and `paperVersions.ts` in the server's `exams` module, `PaperVersionsDialog.tsx` in the editor.

**Not tried:** a real phone, and a real teacher.

#### The work order


- Add a migration for protected, owner-scoped revisions. Store revision ID, author, time, action, format version, document and required assets. Capture meaningful checkpoints such as the start of an editing session, manual saves, imports, bulk changes, publication and restoration. Coalesce autosaves. One Planning paper shared by several sections has one history.
- **Keep the last 20 versions of each paper, plus every published one.** Remove the oldest unpublished ones when a new one is kept.
- A paper with pictures can reach 16 MB, so do not store its pictures again in every version. Keep each picture once and refer to it, delete it with the last version that uses it, and measure the space real papers take before rollout.
- Include the new data in the full backup and restore, and in the removal of a paper or an exam.
- Expose **Fichier → Historique des versions** with a read-only preview. Filter each revision through current permissions and audience rules. Keep old-format readers available.
- Restore into a new draft revision after preserving the current draft and checking for concurrent changes. Show all affected Planning sections before confirmation. Leave the published copy unchanged until the normal publication action. Respect deletion and retention rules for shared assets.

**Done when** a teacher can restore a pre-import version, recover the draft they just replaced and print both correctly. Test expired permission, stale revision, failed restore, shared media, the 21st version, a published version older than the last 20, and backup and restore.

### F12b. Compare versions

After F10, add a summary of changes to text, images, questions and marks between two versions, shown beside the preview. Test it with an older format if F4d was built.

**Built 31 December 2026, for exams and assessments.** In **Fichier → Historique des versions**, each version now shows **Modifications** beside its pages: what changed from it to the copy as it is now, saved or not. **Comparer avec** chooses another version instead. The older copy is always read first. On a phone or a narrow window, **Aperçu** and **Modifications** take turns.

| Group | What it tells |
| --- | --- |
| Questions | Added, removed, moved, another type, another right answer, its lines or drawing. Text made a question, and a question turned back into text, are one change each. |
| Texte | Lines and rows added, removed, moved or rewritten, word by word: what went is struck through, what came is marked. Changes of look, beside changed words too. |
| Images | Added, removed, moved, replaced, resized, with the picture itself |
| Barème | The total (« 20 + 10 » → « 20 + 9 » where parts have scores of their own), then each mark, and what the exam is out of |
| Mise en page | Header, page, language |

- Comparing only reads. The server and the stored format did not change, and only someone who may see the history sees it.
- The same question imported again is recognised by its words, not only by its ID.
- **Nothing that differs is left out:** a test changes each value of the sample papers alone, older and newer formats, and each must be told. What has no words of its own is told as a setting. Another test changes two values at once, one of each kind in every pairing, and neither may hide the other: a review found five cases where one did, corrected before the merge.
- On the 53 papers of the development database, two identical copies never differ and the slowest comparison took 18 ms. Of 97 questions recognised from their writing, 96 are told as text made a question.

**Corrected 31 December 2026, after the owner’s review.** Five differences were hidden:

- **Another right answer among pictures, or choices still blank.** The answer is now told by its picture, or by its number.
- **The exam’s name and marks of then.** Both copies were given the exam’s present ones before they were compared, by the server and by the page. A version is now read as it was saved. Its preview still shows it as it would be restored, with the present ones. The school’s name, which is a setting, is never told as a change.
- **A picture moved past a paragraph while words changed.** Tables, answer lines, two pictures that change places, and a question’s own picture were hidden the same way.
- **Exercises moved from one score to another of the same total**: « Exercices notés ensemble ».
- **A version that cannot be read, on a phone**: **Modifications** says so and offers **Réessayer**.

**Limits.** The preview does not point at the changes. A line rewritten more than by half is told as one removed and one added. Changes of look are told, not described. A drawing that changed is told, not shown. The preview has the exam’s present name and marks, even where **Modifications** tells they changed.

**Where it is.** `config/paperChanges.ts`, `components/PaperChanges.tsx`, `components/PaperVersionsDialog.tsx`. Checks: `paperChanges.test.ts` and the `F12b` checks of `scripts/test-exam-document.mjs`. Chrome only: no real phone and no teacher yet.

## F13. Open a Word file as Word does

**Asked by the owner on 1 January 2027.** The editor behaves like Word first; school tools are there when the teacher wants them. The short way is: open, edit, print.

**Opening.** **Fichier › Ouvrir un document Word** (Ctrl+O), a file dropped on the paper, or a Word file sent from a folder. The paper is there at once, to write in: no window, no AI, no recognition, no question. The caret waits before the first words.

| The file | What happens |
| --- | --- |
| Opens with the school’s header | School’s header is used. The file’s own is kept aside with the paper and can be put back at any time, after a reload too. |
| Opens with little of one: the class, the school’s name, the exam’s title | The same. A paper never has two headers (the owner’s rule, 1 January 2027). |
| Asks something inside its header | The header goes, and what it asks stays at the top of the paper, bold, underlined and coloured as it was. |
| Asks it in the header Word repeats over its pages, beside a figure | The same: the instruction and its figure stay, the rest goes. |
| Is marked out of another number than the exam (« Note : … / 20 », an exam out of 10) | The mark field goes with the header, as School’s prints one, whether it stands beside the first question, in two cells or on two lines, or in Arabic figures. Put back, it is beside its question again, in the very table it came from; any other table is left as it is. The notice says « noté sur 20 dans Word, sur 10 dans l’examen ». The exam’s total never changes by itself. Should the paper print the other mark again, it is among the things to check until it is put right. A part’s own smaller mark, further down, is not a conflict. |
| Gives each exercise its own mark (« …… / 10 » twice, « …… / 4 » and « …… / 16 ») | Each stays with its exercise. What is numbered says what each is for, not its number alone: exercises 1, 2 and 3 count together, and « a) », « b) » are in their exercise. Opening, inserting and the checks before printing read them the same way (`examMarks.ts`). Exercises that add up to another total than the exam’s are among the things to check. |
| Has a mark that may be the exam’s or its first exercise’s | It stays, and is told when it does not go with the exam’s total. |
| Has « …… / 20 » with no « Note », an empty cell or dots beside a question | It may be room for the answer, and stays. Where the question asks for a fraction (« un demi en vingtièmes ») it is no mark at all, and nothing is told. |
| Is one table and nothing else | Its header’s rows go, its questions stay. |
| Has its first questions in the header’s own table, or a figure beside an instruction | The header’s rows go, the questions and the figure stay as they were drawn. |
| Opens with a table no one can be sure of (« Nom », « Âge » over names and figures, several pupils and their classes) | The table stays, whole. |
| Is written in Arabic, or in French | The paper and School’s header are in that language. A file in both keeps the paper’s language. |
| Is a correction | It opens, still says « Corrigé », and the notice warns until it is closed. Printing it for the pupils asks first, as before. |
| Holds something the paper cannot draw | The rest opens. The notice says so, with the details in **Options**. |
| Cannot be read | The paper does not change, and the reason is told. |

**How a header is recognised.** From the top, line by line and row by row in a table, as long as all of it is a header’s own things: the school and who it answers to, the pupil’s fields with only room to write, the class, the school year, the subject, the exam’s name, a logo. The first line or row that is anything else ends it. Three rules, rather than a list of exceptions:

1. **What may be the exam’s stays.** An instruction, a calculation, an equation, a chart, figures, a year or a date with room to write after it, or from before Word files of this kind (« Date : 11/01/1944 »). A title with words no exam’s name has (« Test de combustion »), unless the pupil’s fields follow it. A field that comes again with something else in it (« Nom : Ali », then « Nom : Sara »). A picture, unless it is where a logo stands: over the header, in its first row, or beside the school’s name, in a header that asks nothing. A table no one can part stays whole, as a header seen twice is put right in a moment and a missing question is not seen.
2. **There is one answer.** Opening a file, inserting one and going from one header to the other all ask `openingHeader`, `headingParts` (Word’s page header) and `askedOf` (what a header asks) in `config/wordHeader.ts` (over `headerLines.ts` and `headerTable.ts`). A file put into a draft keeps what the same file keeps when it is opened. Once a header is kept aside, none is looked for under it.
3. **What the teacher changed is theirs.** An instruction taken out of the header is on the paper as writing. When the original header comes back, that instruction is in it again only if nobody touched it, its look included; changed, moved or deleted, the header comes back without it.

**The notice** has one line of its own above the paper and covers nothing of it. It says the one thing that matters most and offers **Restaurer l’en-tête original**, **Options** and ×. It leaves by itself after 12 seconds, unless it is being read or warns of something. Undoing the opening removes it for good; doing it again brings it back.

**A paper with work in it.** The file opens as a fresh copy of the same paper. The earlier work is kept whole as a version, and **Revenir à mon travail** brings it back. None of it stays in the new paper, a hidden reading text included. It does not create a second exam: teachers may not create exams by default, and pupils’ families see the list.

**Menus.** **Fichier** has seven entries: Nouveau, Ouvrir un document Word, Enregistrer sous, Exporter vers Word, Exporter en PDF, Imprimer, Options. **Options** holds the header, Word’s page, what changed, and the less used commands (Infos, Modèles, Historique des versions, the answer key, Raccourcis). AI is in **Évaluation › Assistant IA** only: convert the writing, or read a PDF or photos. **Nouveau** and **Enregistrer sous** make another exam for who may create one, and use templates for others.

**Limits.** An exercise’s date from 2007 on (« Date : 11/03/2011 »), right under the header, is still read as the day of the exam: it goes aside and comes back with the original header. Margins stay the paper’s on an upright page; Word’s are one click away in **Options**. A PDF cannot be opened as a document. While `EXAM_PAPER_NEW_EDITING` is off, the file keeps its own header in place of School’s, as the kept header is a newer piece. Teacher Files already kept Word’s header and did not change.

**Where it is.** `config/wordOpen.ts`, `components/WordOpenedNotice.tsx`, `components/PaperOptionsDialog.tsx`, `components/SaveAsDialog.tsx`, `hooks/usePaperCopy.ts`, and the `wordHeader` piece of the paper (reads 7). Checks: `wordOpen.test.ts`, `ExamPaperWordHeader.test.ts` and `scripts/test-exam-word-first.mjs`. The owner’s review of 1 January (two instructions set aside, an old reading text coming back, two headers, the correction’s label twice, the notice back after an undo) is corrected and in them, and so are the next two of the same day (questions in the header’s table, a table of names and ages, a calculation right under the subject; then a figure beside an instruction, years to write about, several pupils, words lost when the school’s header is asked for again, an instruction printed twice), and a figure in Word’s page header, a past date, an exercise’s title, lost colours, insertion and two marks. Chrome only: no real phone and no teacher yet.

## SVT. Owner walkthrough with the original Word paper

Use a private copy of **Evaluation SVT Unite 2 - 6eme (v2).docx**. The checks below use the source document's content. They are targets for implementation. Keep originals and captured PDFs outside Git. Create a synthetic equivalent for automated tests.

| Stage | Exercise |
| --- | --- |
| F1–F2 | Start with a structured draft containing the same prompts. Click inside « Le mouvement volontaire naît… », edit a word and use arrows to reach the first choice of exercise 2 through the intervening text. Continue through all seven exercises, including the Arabic questions. No settings panel or repeated click is required. |
| F3–F4c | Select from the middle of one sentence into the next question, format, replace and undo. Add a paragraph between exercises. Move the diagram question with its answer space. Save, reopen and compare the text and caret behaviour. |
| F5–F8 | Confirm five French exercises worth 3, 3, 3, 3 and 8, and two Arabic exercises worth 4 and 6. The Arabic sub-questions of the first exercise carry 1, 1 and 2. Check totals without double counting. |
| F9 | Import the untouched file locally and repeat the edits before and after recognition. Keep all four checkbox choices in exercise 2, both true/false statements in exercise 3, and both the checkbox row and completion sentence in exercise 4. |
| F9–F11 | Keep the nervous-system diagram with five numbered answers in exercise 5, the Arabic illustration with its passage, the RTL identification row and the two-column classification table. Preserve header images according to the chosen header. Inspect each PDF page for omissions, duplicates, clipping and unexpected splits. |
| F12a | Restore the pre-edit version and verify the previously edited version remains available. |

An imported paper containing only ordinary text cannot prove navigation through structured questions. Always keep the structured test in the suite.

## Verification and handoff

**For F1**, run the first command after adding the named case. It must fail when no check matches the name. Then run the relevant existing browser suites against the isolated builder.

```sh
bun apps/dashboard/scripts/test-exam-document.mjs "F1 crosses two prompts"
bun apps/dashboard/scripts/test-exam-document.mjs E11
bun apps/dashboard/scripts/test-exam-writing-focus.mjs
bun apps/dashboard/scripts/test-exam-document.mjs
```

**For subsequent deliveries**, choose the affected suites first. Run the broader School checks before shipping changes to production. The root `test:exams` covers server exam tests. Run dashboard cases separately.

```sh
bun apps/dashboard/scripts/test-exam-span.mjs
bun apps/dashboard/scripts/test-exam-exercises.mjs
bun apps/dashboard/scripts/test-exam-reuse.mjs
bun apps/dashboard/scripts/test-exam-ribbon.mjs
bun apps/dashboard/scripts/test-exam-word-import.mjs
bun apps/dashboard/scripts/test-exam-word-trip.mjs
bun apps/dashboard/scripts/test-exam-word-files.mjs "<private inputs>" "<PDF output>"
bun test ./apps/dashboard/tests/features/Exams
bun test ./packages/contracts/tests
bun run test:exams
bun run test:ownership
bun run test:security
bun run test:server-i18n
bun run test:backup
bun run test:boundaries
bun run i18n:check
bun run typecheck
bun run lint
bun run build
```

The Word files script expects `ce2.docx`, `6eme.docx`, `cm2.docx` and `ar.docx`. Keep that set intact. Add a separate optional SVT case for the v2 file. Check desktop and phone, keyboard and touch, French and Arabic, development and production. Include a long paper, zoom changes, page reflow, browser composition, lost network and retry. Verify typing stays responsive without reparsing the full paper on each keystroke. Run the relevant contract, assessment, ownership and migration tests when changing storage, and `bun run test:backup:db` for F12a.

**Package work.** School owns school behaviour, persistence and translations in `packages/contracts/src/locales/`. Keep generic caret, selection, ribbon and document capabilities in the single `najm-editor` package. Use a separate Najm development workspace for upstream changes. The Desktop checkout is read-only reference. Run the [Najm checks](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md#najm-checks) and obtain approval for a feature release before publishing. Consume only a published exact version in School, update the root, dashboard and server pins together, retain `"$najm-editor"` in overrides, update `bun.lock` with Bun and verify the matching reference. No local package links or copied sources.

**At each handoff**, give the owner the sample, a short sequence to try, the observed result, automated checks, remaining limitations and the next step. Mark a step complete only when its acceptance cases pass. Keep comments and review workflows, and further advanced Word fidelity work, as separate follow-ups after the core editing work.
