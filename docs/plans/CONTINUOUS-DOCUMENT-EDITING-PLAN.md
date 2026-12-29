# Continuous document editing for exams and assessments

**Proposed 29 December 2026 · Start with [F1](#f1-move-through-existing-questions-with-the-keyboard).** This is the active work order for making the current School editor feel like writing in Word. All twelve steps below describe remaining work. The owner can try each delivery directly in the editor.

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

| Step | Teacher benefit | Dependency and owner |
| --- | --- | --- |
| [F1](#f1-move-through-existing-questions-with-the-keyboard) | Move between questions without another click | School first, current paper format |
| [F2](#f2-edit-the-words-the-teacher-sees) | Correct all visible question wording on the page | School, build on F1 |
| [F3](#f3-make-editing-across-boundaries-predictable) | Select, format, paste and delete across boundaries | School and generic Najm selection support after F1–F2 |
| [F4](#f4-keep-document-content-and-attach-school-meaning) | Attach questions to ordinary document content | School contracts and persistence, Najm document operations |
| [F5](#f5-add-an-optional-évaluation-tab) | Reach school tools from one optional tab | Can start after F2, connect F4 actions as they land |
| [F6](#f6-suggest-exercises-locally-while-preserving-the-writing) | Recognize exercises locally without rewriting them | F4 and F5 |
| [F7](#f7-edit-marks-where-they-appear) | Edit points in place and see reliable totals | F4 and F5, can proceed alongside F6 |
| [F8](#f8-insert-editable-question-templates-at-the-caret) | Insert editable question examples | F4, F5 and scoring rules from F7 |
| [F9](#f9-open-word-files-as-editable-documents) | Import a Word paper and optionally add school features | F4, F6 and F7 |
| [F10](#f10-protect-existing-papers-and-roll-out-gradually) | Reopen older papers and recover safely | Run compatibility checks from F1. Gate each new write format from F4. Complete rollout here. |
| [F11](#f11-compare-and-repair-ai-suggestions-selectively) | Compare AI suggestions and correct one exercise at a time | Optional after F9 and F10 |
| [F12](#f12-restore-earlier-versions) | Review and restore saved versions | After F10, independent of AI |

**Ship the keyboard improvement first.** F1 and each family in F2 can reach existing papers independently. Run the applicable F10 checks at every delivery. Hold wider rollout of the new paper format until the full F10 recovery exercise passes.

**Build F3 and F4 together in small steps.** Start with a reversible representation of two short-answer prompts, then implement selection and formatting across them. Add replacement, split and merge with position tracking. Repeat with choices, then the remaining question families. Use the new format only for edits that would lose content or grading information in version 1.

## Current implementation

School and the read-only Najm reference both report `najm-editor@0.5.7`. Verify the pin again before development. The shared document view is already the default for both owners. The [shared editor plan](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md) records the integration and the [free-writing plan](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md) records earlier features.

| Existing code | What it means for this work |
| --- | --- |
| [toDocument.ts](../../apps/dashboard/src/features/Exams/paper/adapter/toDocument.ts) and [schoolExtensions.tsx](../../apps/dashboard/src/features/Exams/paper/adapter/schoolExtensions.tsx) | Free writing becomes native document blocks. A `school.question` extension references a question by ID. School still holds its words, choices and answers. |
| [PaperEditing.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperEditing.tsx) and [ExamPaperBuilder.tsx](../../apps/dashboard/src/features/Exams/paper/components/ExamPaperBuilder.tsx) | Inline editing, pointer placement, Tab within a question and some row commands already exist. `chooseOnSheet` can select a question with its panel closed. Reuse these paths. |
| [PaperDocument.tsx](../../apps/dashboard/src/features/Exams/paper/components/PaperDocument.tsx) and [places.ts](../../apps/dashboard/src/features/Exams/paper/adapter/places.ts) | `HostWords` shares character formatting with an active field. `focus(at)` can target a native document selection. A position inside a School prompt needs a field address as well. |
| [paperSpan.ts](../../apps/dashboard/src/features/Exams/paper/config/paperSpan.ts) and [Step 16](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-16-one-selection-across-the-paper) | Cross-block selection already handles whole questions. The missing case is a range beginning inside one field and ending inside another. |
| [usePaperDocument.ts](../../apps/dashboard/src/features/Exams/paper/adapter/usePaperDocument.ts), [applyDocumentChange.ts](../../apps/dashboard/src/features/Exams/paper/adapter/applyDocumentChange.ts) and [useExamPaperEditor.ts](../../apps/dashboard/src/features/Exams/paper/hooks/useExamPaperEditor.ts) | Keep one conversion path, School history and autosave. A focus change alone must never dirty a paper. |

Under `apps/dashboard/src/features/Exams/paper/`, paths below are relative to that directory unless linked elsewhere.

## F1. Move through existing questions with the keyboard

**First change for the coder.** Use the isolated builder in [test-exam-document.mjs](../../apps/dashboard/scripts/test-exam-document.mjs). Add a small structured paper with two adjacent short-answer prompts and a free paragraph. Add a test named `F1 crosses two prompts without opening settings`. Click midway into the first prompt, insert a character, move to its last visual line, press Down, type in the second, then press Up to return. Check the exact text, caret offsets, active field and closed panel. Run this case before changing the code and record which transition fails.

1. Derive the ordered list of visible editable fields from the same paper order and rendering rules used for the sheet. Start with prompts. Extend to part titles, options, rows, sub-questions and adjacent native text. Exclude hidden answers, placeholders, measurement copies and repeated page fragments. Deduplicate by logical field, keeping the visible fragment for placement.
2. Identify a target by owner, block ID, field name, row or choice identity where available, and character offset. Use transient positions for rows lacking IDs until F4. Never save a page coordinate or use the displayed exercise number as an ID.
3. In `components/PaperEditing.tsx`, let the browser handle movement inside a field. At a collapsed caret on the first or last visual line, Up or Down should enter the previous or next field at the nearest horizontal position. At a visual text edge, Left or Right should continue in the correct direction for that line. Respect mixed-direction runs, wrapping, zoom, accents, Arabic combining marks and empty fields. Leave modified arrows, text selection and active IME composition alone.
4. Commit pending input once before moving. Reuse the existing field-opening path with a collapsed range and `panel: false`. For native text, reuse `PaperDocument` and its handle. Restore the caret after the target mounts, scroll only enough to reveal it, and keep typing focus on touch devices. Cancel pending moves on owner change or if the target disappears.
5. Test both directions between native text and a School field. If the native editor consumes a necessary boundary event, add a small generic callback in Najm and release it through the package process below. Ship the working School-to-School path separately. Keep F1 open until both directions pass.

**Done when** a teacher can correct consecutive prompts without a second click, including across a page break, and retrace the path in RTL. Movement creates no undo entry or save request. Undo after typing restores the last edit. Tab, Shift+Tab, Ctrl+Enter, keyboard access to the ribbon and explicit settings still work. F1 requires no change to stored data.

## F2. Edit the words the teacher sees

Extend `EditableText` and the existing question renderers. Make a single click or tap position the caret. Preserve double-click word selection, drag selection, long-press, the current formatting tools and the active text selection when using the ribbon. A click on a number or object selects its controls. Opening a form is an explicit action.

| Question family in [the contract](../../packages/contracts/src/examPaper.ts) | Direct edit coverage |
| --- | --- |
| `short_answer`, `writing`, `fill_blank`, `mark` | Prompt, instructions and visible sentences. Preserve blanks, marked spans and answer space. |
| `mcq`, `true_false`, `reorder` | Choice text, statements and list items. Preserve the association between each item and its correction when moved. |
| `matching`, `transform`, `table`, `classify` | Both visible columns, row labels, headings and editable cells. Keep the key's matching and classification data private. |
| `operations`, `figure`, `chart`, `problem`, `label` | Expressions, captions, labels, axes and sub-questions. Keep equation, drawing, graph and image controls for object changes. |

Use `config/exerciseNames.ts` and `config/exerciseNumbering.ts` for authored titles, automatic numbers and sub-question letters. Preserve intentionally cleared titles. Support editable expected answers only in the authorized correction view. Keep advanced type, layout, bank and correction settings available from the existing panel.

**Done when** each of the 16 types has an edit, undo, redo, save, reopen and pupil/key comparison. Add tests for an empty choice, a reordered answer, replacing an image caption and changing a French word beside Arabic text. If a renderer lacks an editable field, record that gap against its type until covered.

## F3. Make editing across boundaries predictable

Extend the shared selection and command path. Start with two prompts, then a prompt and free writing, then rows and mixed objects. Keep one anchor and one moving end. For F3, only write operations that round-trip through the current paper format. Carry any missing cases into the matching F4 implementation and keep their acceptance tests open.

| Gesture | Behaviour |
| --- | --- |
| Enter or Shift+Enter | Enter inserts a paragraph in prose. Shift+Enter inserts a soft break. Enter in a choice adds a row. Enter on an empty final row exits to prose. Preserve list continuation and Ctrl+Enter to add a question when one is active. |
| Tab or Shift+Tab | Traverse choices or table cells in their existing order. Leave the final field predictably and retain normal keyboard access to the rest of the UI. |
| Backspace or Delete | Delete the selected characters. Join compatible prose at an edge. At a protected boundary first select or identify the object. Never silently merge two graded questions or discard a key. |
| Drag, Shift+click, Shift+arrow or touch selection | Extend both ways through individual words, across pages and mixed languages. Show one continuous selection. Keep pictures and diagrams whole, and retain rectangular table selections. |
| Format or type over a selection | Format just the selected words and show mixed styles correctly. Replace only the selected content. Keep unselected prefixes, suffixes, images and their formatting. |
| Cut, copy, paste or move | Validate the complete edit before changing anything. Copying to Word or another app exposes pupil-visible material only. Preserve authorized structured reuse inside School. A move retains IDs. A duplicate gets fresh IDs and remapped references. |
| Undo or redo | Restore text, attachments, metadata, selection and focus in one School history step for each compound action. Keep the existing grouping for ordinary typing. |

**Engineering sequence.** Add pure range tests before connecting pointer and keyboard input. Najm currently represents an extension as a whole object in a document range. Use native text blocks to display and edit prompts wherever School can map them back losslessly. For the remaining widgets define a generic way to enter or leave the object. Keep one selection store and let Najm handle document ranges. Reuse the F4 position mapping for both reads and edits.

**Done when** selecting from the middle of prompt A to the middle of prompt B can apply bold, copy, replace and undo precisely. Test reversed selections, word paste with formatting, rejected oversized paste, protected header and reading passage, an image between prompts, and deletion of an entire graded item. If replacing a range would remove grading data, identify the affected questions and provide a safe cancel path before irreversible loss.

## F4. Keep document content and attach school meaning

**Recommended design.** Start with the F3 short-answer prompts. Render each as native editable text plus its answer area. Add an MCQ with stable choice IDs next. Use version 1 as the authoritative paper wherever the mapping is lossless. Prove that opening, editing and saving these cases preserves the original question, scoring and printed layouts.

A paragraph may be added inside a question, split around a table, or shared with several sub-questions. Test these examples against version 1. Where it cannot represent a valid edit, introduce a version 2 School paper for those drafts. The proposed ownership below applies to that format.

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

**Done when** a teacher can turn selected material into a question, insert an explanation and a picture between its paragraphs, move it, duplicate it, detach one copy and undo each action. Reload and compare the pupil and correction copies. Complete this sequence for short answers and MCQs first, then each F2 family. Apply the [F10 safeguards](#f10-protect-existing-papers-and-roll-out-gradually) before enabling any new-format save.

## F5. Add an optional Évaluation tab

Keep **Accueil** for writing and **Insertion** for general document objects. Add a stable **Évaluation** tab using the current two-row ribbon. Keep the active tab when the caret crosses question boundaries. A teacher who never chooses this tab can still prepare and print a complete paper.

| Group | Commands |
| --- | --- |
| Structure | Exercice, Question, Sous-question, Reconnaître |
| Réponses | Lignes, Cases à cocher, Tableau, Schéma |
| Barème | Points, Total, Afficher les points |
| Correction | Corrigé, Réponse attendue, À vérifier |
| Réutiliser | Modèles, Banque, Enregistrer la sélection |

Use `components/DocumentPanel.tsx` to bind the existing actions. The current `ExtensionTool.tab` accepts a fixed list. If a true host tab needs a new API, add generic host tab registration in the shared package. Keep School labels and icons in School. Preserve the existing insertion shortcuts while teachers learn the new location.

Offer **Question** on a selected paragraph and **Propriétés** on a linked question. Place optional actions outside the printed text. Use visible focus and accessible names. On phones use a labelled **Évaluation** entry and a compact sheet. Closing it restores the selection. Keep actions reachable in Focus mode through **Outils** and Alt+F10.

**Done when** one keyboard-only path and one touch path can link, inspect and detach a selection. Escape restores the caret. Test French, Arabic, English and Spanish, RTL layout, folded groups and the visible tab panel. A generic Najm letter or invoice never displays School tools.

## F6. Suggest exercises locally while preserving the writing

Build on [writtenExercises.ts](../../apps/dashboard/src/features/Exams/paper/config/writtenExercises.ts) and [writingQuestion.ts](../../apps/dashboard/src/features/Exams/paper/config/writingQuestion.ts). Keep manual **Reconnaître**. Add optional local suggestions after a pause, paste or import. A suggestion is a quiet indicator beside the document. It never moves the caret, changes the text, sends a request or creates an undo entry.

1. Detect headings, question numbers, letters, checkboxes, answer lines and points in French and Arabic. Ignore already linked ranges and ambiguous math. Debounce work, inspect changed regions during typing and discard stale suggestions.
2. Highlight the exact source. Offer **Accepter**, **Modifier**, **Ignorer** and **Tout garder en texte**. Remember dismissals while the relevant text is unchanged. Allow suggestions to be turned off.
3. On acceptance, bind the existing content in place. Keep literal headings, tables, images and spacing. Prevent duplicate numbers, points and attachments. Preserve an exercise containing different task types. Group the accepted changes into one undo step.

**Done when** recognition works offline on a typed paper and a Word import. Dismissing all proposals leaves the saved paper unchanged. Running it twice creates no duplicates. Verify `x/2`, `س/٢`, dates, an ordinary numbered list, Arabic sub-questions and a mixed exercise.

## F7. Edit marks where they appear

Use the existing points fields, `config/scoreBox.ts` and scoring helpers. Clicking a linked mark opens a small numeric control. Enter commits, Escape cancels, and the caret returns to its place. Accept local decimal separators and Arabic digits within the existing limits. Keep incomplete input local. A typed « (2 pts) » remains prose until confirmed.

- Give each value one source. If a teacher links a literal score, update the displayed token in place. Keep the surrounding font, spacing and language. Hiding marks for pupils leaves scoring intact.
- Sum graded children once. Show a parent target separately from its computed subtotal. A missing value and an explicit zero are distinct. Warn about mismatches and offer a link to the affected exercise.
- Preserve separate section scales. Show French **20/20** and Arabic **10/10** separately for the SVT sample. Combining or rescaling requires an explicit preview, including rounding and the target total. Keep Planning constraints and server validation.
- The current MCQ has one `correctChoiceId`. Preserve several visible checkboxes in the paper. Never infer a single correct answer for « Je coche les bonnes réponses ». Where multiple correct answers are needed, add a validated multi-answer key through F4 with scoring and export tests, or leave the correction unassigned and flagged.

**Done when** entering « 1,5 », moving a sub-question, deleting a scored question and undoing give the same totals in the ribbon, Plan, print, key and reopened paper. Verify a free-writing paper without linked marks still saves.

## F8. Insert editable question templates at the caret

Reuse `config/paperReuse.ts`, the question bank and the existing insertion commands. Offer the most common templates first, with small previews for a short answer, MCQ, true/false, blanks, matching, writing lines, a calculation, a table and a labelled diagram. Cover all F2 types through **Autres modèles**.

- A click inserts at the remembered caret or applies to compatible selected content. Focus the first editable words. Keep unused placeholder hints out of print, export and search.
- Preserve surrounding styles, lists, paragraph direction and any following answer space. Let teachers add, remove or reorder rows directly. Offer **Conserver comme texte** to remove the link safely.
- Reuse only authorized bank content. Give the copy its own IDs and assets. Never mutate the source template. Warn before replacing existing content or exceeding paper limits.

**Done when** inserting in the middle of a styled paragraph, editing the example, undoing and redoing preserve both halves. Test a saved selection containing an image, answer lines and a correction in another authorized paper.

## F9. Open Word files as editable documents

Keep the current local Word reader and preview. Extend [WordImportDialog.tsx](../../apps/dashboard/src/features/Exams/paper/components/WordImportDialog.tsx), `config/docxWriting.ts`, `config/paperImportWord.ts` and `config/paperDocx.ts`. Keep shared Word operations in `najm-editor/docx` where they already exist.

1. **Open locally.** Show the paper with the available Word or School header choices and clear warnings for unsupported layout. Default to editable content. Ask before replacing a populated paper. Preview and cancellation must leave the draft unchanged.
2. **Preserve the source.** Keep authored runs, mixed directions, tables, drawings, equations, page starts and picture relationships. Associate captions and label rows by source position and structure. Preserve original image data where supported. Flag any simplified object or layout. Never silently drop an exercise, redraw a diagram with AI or guess an image from nearby text.
3. **Offer school features.** Allow **Garder le document** or **Repérer les exercices**. Run F6 on the imported document locally. Review the exact ranges and F7 score groups. Skipping recognition leaves every imported word editable. An import and a later recognition are separately undoable.
4. **Compare.** Check the source Word PDF, editor preview, saved and reopened paper, pupil PDF and exported DOCX. Compare content and associations first, then pagination, spacing and object placement with the same fonts and paper size. Record each unsupported difference.

**Done when** [the SVT walkthrough](#svt-owner-walkthrough-with-the-original-word-paper) passes both directly after import and after optional recognition. The direct path works with AI unavailable. Retain the existing [W7 samples](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md#w7--word-papers-in-school) and confirm that rejected files, failed image decoding and cancelled imports preserve the original paper.

## F10. Protect existing papers and roll out gradually

Compatibility starts with F1. Use [PAPER_OWNERS](../../apps/dashboard/src/features/Exams/paper/config/paperOwner.ts) for exams and assessments. Exercise both paths for every change involving persistence, permissions or output.

| When | Required evidence |
| --- | --- |
| F1–F3 | Record a version 1 paper before editing. Opening, navigating and closing it changes nothing. A single edit changes only its intended content. Check existing drafts, published papers, read-only views and both pupil and key output. |
| Before the first F4 format change | Add narrow, validated readers before enabling writes. Round-trip representative papers from every question family. Test old-client save attempts, stale drafts, pending local changes and a failed conversion. Back up the original when conversion is needed. |
| F4–F9 | Start with test drafts. Convert only on an intentional edit requiring the new format. Keep unsupported content unchanged. Verify every owner, publication path, bank selection and export. Keep published snapshots intact. |
| Wider release | Rehearse recovery using the prior compatible build and original snapshot. Enable new writes progressively. Keep a switch to pause them if checks fail. |

- Keep one draft saver, one history and the current owner-scoped document identity. Preserve `config/paperUndoStore.ts` recovery. Add an atomic expected-revision check for new-format writes. Preserve unsaved edits on conflicts and provide a way to review or recover them. Prevent older clients from overwriting content they cannot read.
- Keep year, ownership, planning targets, held-paper rules, `withExamFacts` and publication behaviour. Revalidate permissions on each server operation. Save linked section targets consistently. Reading an old paper alone never migrates it.
- Route audience rendering through [toOutput.ts](../../apps/dashboard/src/features/Exams/paper/adapter/toOutput.ts). Verify pupil HTML, clipboard, search, accessibility text, PDF and DOCX contain no private corrections or hidden answer markers. Verify the authorized key separately.
- Restrict `?editor=old` to compatible papers. A rollback must leave newer drafts recoverable with a capable reader. Never downgrade by discarding unsupported content. Pause rollout for lost text, broken IDs, wrong totals, crossed owners, leaked answers, overwritten publications or missing printed material.

**Done when** old and new drafts survive save, reload, failed save, retry, concurrent change, print and publication under both owners. Demonstrate rollback without losing a new-format edit. Record any remaining legacy widgets and their exact limitations before retiring any existing path.

## F11. Compare and repair AI suggestions selectively

This combines the previously discussed Steps 22 and 23. The existing [AI dialog](../../apps/dashboard/src/features/Exams/paper/components/AiConvertDialog.tsx) already supports preview, choosing items and score options. Extend that workflow with precise comparison and targeted correction.

1. Show **Original** and **Proposition** at the same exercise, with a toggle on small screens. Surface changed text, moved or missing images, direction, choices, points and ambiguous associations. If a reliable comparison is unavailable, show both versions and mark the item for review.
2. Keep source images and diagrams linked to their original IDs. Use `config/paperConvert.ts` and `config/convertDrawings.ts` to reconcile proposals. Reject unknown media references and preserve unmatched material in its original location.
3. Offer **Tel quel**, **Appliquer**, **Corriger** and **Relire cet exercice**. Reprocess only the selected material using the authorized AI path. Preserve previous acceptances and manual edits elsewhere. Validate the result and source revision before applying. Cancel, timeout or stale responses leave the current draft intact.
4. Use deterministic recorded responses in tests. Cover omissions, duplicate choices, missing images, wrong language, altered numbers and reordering. Keep sensitive or private fixtures out of source control and external services.

**Done when** repairing only SVT exercise 4 leaves the other six exercises, both diagrams and both score groups unchanged. The teacher can dismiss every proposal, complete the paper locally, or undo one accepted batch.

## F12. Restore earlier versions

This is [Step 20](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-20-versions). It adds durable server history alongside current local undo. Keep [Step 21, Focus mode](../archive/plans/EXAM-PAPER-FREE-WRITING-PLAN.md#step-21-full-screen-writing) as a regression check.

- Add a migration for protected, owner-scoped revisions. Store revision ID, author, time, action, format version, document and required assets. Capture meaningful checkpoints such as manual saves, imports, bulk changes, publication and restoration. Coalesce autosaves and define retention and storage limits before rollout.
- Expose **Fichier → Historique des versions** with a read-only preview and summary of changes to text, images, questions and marks. Filter each revision through current permissions and audience rules. Keep old-format readers available.
- Restore into a new draft revision after preserving the current draft and checking for concurrent changes. Show all affected Planning sections before confirmation. Leave the published copy unchanged until the normal publication action. Respect deletion and retention rules for shared assets.

**Done when** a teacher can restore a pre-import version, recover the draft they just replaced and print both correctly. Test expired permission, stale revision, failed restore, shared media and an older format.

## SVT. Owner walkthrough with the original Word paper

Use a private copy of **Evaluation SVT Unite 2 - 6eme (v2).docx**. The checks below use the source document's content. They are targets for implementation. Keep originals and captured PDFs outside Git. Create a synthetic equivalent for automated tests.

| Stage | Exercise |
| --- | --- |
| F1–F2 | Start with a structured draft containing the same prompts. Click inside « Le mouvement volontaire naît… », edit a word and use arrows to reach the first choice of exercise 2 through the intervening text. Continue through all seven exercises, including the Arabic questions. No settings panel or repeated click is required. |
| F3–F4 | Select from the middle of one sentence into the next question, format, replace and undo. Add a paragraph between exercises. Move the diagram question with its answer space. Save, reopen and compare the text and caret behaviour. |
| F5–F8 | Confirm five French exercises worth 3, 3, 3, 3 and 8, and two Arabic exercises worth 4 and 6. The Arabic sub-questions of the first exercise carry 1, 1 and 2. Check totals without double counting. |
| F9 | Import the untouched file locally and repeat the edits before and after recognition. Keep all four checkbox choices in exercise 2, both true/false statements in exercise 3, and both the checkbox row and completion sentence in exercise 4. |
| F9–F11 | Keep the nervous-system diagram with five numbered answers in exercise 5, the Arabic illustration with its passage, the RTL identification row and the two-column classification table. Preserve header images according to the chosen header. Inspect each PDF page for omissions, duplicates, clipping and unexpected splits. |
| F12 | Restore the pre-edit version and verify the previously edited version remains available. |

An imported paper containing only ordinary text cannot prove navigation through structured questions. Always keep the structured test in the suite.

## Verification and handoff

**For F1**, run the first command after adding the named case. Check that the filter ran a test. Then run the relevant existing browser suites against the isolated builder.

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
bun run test:boundaries
bun run i18n:check
bun run typecheck
bun run lint
bun run build
```

The Word files script expects `ce2.docx`, `6eme.docx`, `cm2.docx` and `ar.docx`. Keep that set intact. Add a separate optional SVT case for the v2 file. Check desktop and phone, keyboard and touch, French and Arabic, development and production. Include a long paper, zoom changes, page reflow, browser composition, lost network and retry. Verify typing stays responsive without reparsing the full paper on each keystroke. Run the relevant contract, assessment, ownership and migration tests when changing storage.

**Package work.** School owns school behaviour, persistence and translations in `packages/contracts/src/locales/`. Keep generic caret, selection, ribbon and document capabilities in the single `najm-editor` package. Use a separate Najm development workspace for upstream changes. The Desktop checkout is read-only reference. Run the [Najm checks](../archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md#najm-checks) and obtain approval for a feature release before publishing. Consume only a published exact version in School, update the root, dashboard and server pins together, retain `"$najm-editor"` in overrides, update `bun.lock` with Bun and verify the matching reference. No local package links or copied sources.

**At each handoff**, give the owner the sample, a short sequence to try, the observed result, automated checks, remaining limitations and the next step. Mark a step complete only when its acceptance cases pass. Keep comments and review workflows, and further advanced Word fidelity work, as separate follow-ups after the core editing work.
