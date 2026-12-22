# Reusable document editor · Extraction record

Archived 21 December 2026. This preserves the engineering decisions, regression cases and release evidence at the time of the UI review. See the [active plan](../../plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md) for remaining work, current release checks and the teacher interface.

**Proposed 2026-12-20 · One package in Najm, one version, four public imports.** Start with [E0 in School](#e0-protect-the-current-editor) and [E1 in Najm](#e1-extract-one-working-module). The APIs below are proposed. This plan makes no release or application changes. **E0 is recorded (2026-12-20), awaiting the owner's two printouts. E1 to E8 are built on a Najm branch, not merged or published. E9's candidate was checked, and `najm-editor@0.1.0` is published on npm. A review then found six problems in it. [E9.1](#e91-stabilize-before-release) fixed them, `najm-editor@0.2.0` is published, and 0.1.0 is deprecated. A second review found five more in 0.2.0. [E9.2](#e92-document-switching-printing-and-data-integrity) fixed them: `najm-editor@0.2.1` is published and 0.2.0 deprecated. A further review found four of those problems still reproducible in 0.2.1. [E9.3](#e93-document-identity-and-persistence-reliability) fixed them as a 0.2.2 candidate. A review of that candidate found five more; [E9.4](#e94-drafts-remounts-and-what-belongs-to-one-document) fixed them, [E9.5](#e95-editors-taken-away-undo-before-leaving-and-block-identity) three more, [E9.6](#e96-every-command-of-an-editor-gone-and-saving-turned-off) three more, and [E9.7](#e97-a-flush-when-saving-turns-off-and-the-print-check) the last two, all in the same unreleased 0.2.2. School's adoption, the rest of E10, waits for 0.2.2.**

Extract the existing Word-style editor so another app can edit, save, print and exchange documents locally without School, a login or AI. Teachers keep working in the current exam and assessment screens throughout. Their existing `ExamPaper` records remain readable without a data migration.

The first independent document is a bilingual business letter with a logo, French and Arabic paragraphs, a table, a signature and page numbers. An invoice with a calculated total then proves an app can add its own behavior through the public API.

## Delivery order

The [exam editor plan](../../plans/EXAM-PAPER-FREE-WRITING-PLAN.md) tracks teacher features. Steps 0 and 10–19 are marked implemented and awaiting owner checks. Steps 1–9 are [archived](EXAM-PAPER-FREE-WRITING-STEPS-1-9.md). Preserve their behavior and tests. The E numbers below track extraction only.

| Step | Repository and deliverable | Ready when |
| --- | --- | --- |
| [E0](#e0-protect-the-current-editor) | School · Capture existing behavior | A reviewer can compare edits, saves and printouts against a recorded baseline |
| [E1](#e1-extract-one-working-module) | Najm · Create `packages/najm-editor` and extract math | A headless consumer can import the root and reproduce the original math cases |
| [E2](#e2-define-the-document-and-school-adapter) | Najm · Document model. School · Mapping fixtures | Portable documents round-trip and the expected changes to old papers are specified |
| [E3](#e3-edit-a-letter-outside-school) | Najm · React editor and playground | Two editors can type, format, undo and reopen independently |
| [E4](#e4-share-editing-commands-and-history) | Najm · Commands, selection, search and history | A compound edit succeeds or fails as one operation |
| [E5](#e5-share-tables-images-and-movement) | Najm · Tables, images and drag controls | Formatted objects survive moving, undo and reload |
| [E6](#e6-share-pagination-and-printing) | Najm · Page layout, preview and print | Letter preview and printed pages agree at fixed fonts and page size |
| [E7](#e7-extract-local-word-conversion) | Najm · `najm-editor/docx` | Local Word round trips preserve supported content and identify losses |
| [E8](#e8-extract-the-ribbon-and-extension-api) | Najm · Two-row ribbon and extensions | The playground adds invoice totals without editing library code |
| [E9](#e9-verify-an-independent-installation) | Najm · Pack and test the release candidate | A clean React app and a headless script use the same archive |
| [E10](#e10-release-and-pin-one-version) | Najm · Approved release. School · Exact version and adapter | School uses the published package and old papers round-trip through the adapter |
| [E11](#e11-switch-school-to-the-shared-editor) | School · Gradual switch and cleanup | Exams and assessments use the shared editor with one save path and one history |

**Repository handoff.** Work on the library from a Najm development workspace. The separate Desktop checkout is read-only from School under the [repository rules](../../../AGENTS.md#local-najm-package-sources). Only the Najm playground uses a workspace dependency. School consumes an exact published version. Keep the current implementation in School until its replacement passes the corresponding checks. Record the source revision for each extraction and carry forward any intervening fixes.

**How to read the checks.** E1–E8 run against synthetic examples in Najm. School-specific instructions in those steps define adapter requirements for E10–E11. Keep School fixtures and student or teacher material in School. If publication is deferred, E9 still produces a tested standalone editor and the existing School screens keep working.

## Package boundaries

Use the same multi-entry approach as `najm-offline`. Keep `najm-editor` a sibling of `najm-kit`. Give it one manifest, changelog, package test suite and release. The following are the only public import paths in the first release.

| Public import | Responsibility | Dependency rule |
| --- | --- | --- |
| `najm-editor` | Versioned JSON model, validation, commands, selection, formatting, math, history, layout calculations and extension contracts | Portable TypeScript. No DOM, React, Next, ZIP reader or School imports |
| `najm-editor/react` | `NDocumentEditor`, read-only view, DOM selection, rendering, keyboard, touch, measurement, clipboard, ribbon and print | Uses the root API. React and React DOM are optional peers required by this entry |
| `najm-editor/docx` | `importDocx`, `exportDocx`, numbering, equations, styles, tables, media and conversion notices | Uses the root API and a ZIP dependency such as `fflate`. Runs headlessly |
| `najm-editor/styles.css` | Scoped editing, toolbar, page and print styles | Explicit stylesheet import. No global reset, theme provider or required app stylesheet |

```text
najm/
  packages/najm-editor/
    package.json  tsconfig.json  tsup.config.ts  README.md  CHANGELOG.md
    src/
      index.ts
      core/  formatting/  history/  layout/  math/  tables/  images/  extensions/
      react/  clipboard/  ribbon/
      docx/
      styles.css
    test/
  apps/playground/                         # Letter, invoice and multi-editor examples

school/
  apps/dashboard/src/features/Exams/paper/
    adapter/                               # ExamPaper mapping, output and extension registration
    config/  components/  hooks/           # Teacher workflows and existing persistence
```

Add each public entry when its implementation exists. The root must never re-export the UI or converter. Keep browser event handling in the React entry and reusable transforms in portable modules. Load `najm-editor/docx` on the first Word action. A ZIP dependency may be installed with the package while staying outside the editor's initial browser bundle. Verify both the dependency graph and emitted files.

### Decisions that keep the engine reusable

- **One source of truth.** School keeps `ExamPaper` as the saved draft and the authoritative state during extraction. Project its current revision into the editor. Apply an accepted change back through the existing change function once. A standalone app owns a generic document directly. No effect loop synchronizes two writable copies.
- **One set of public imports.** The library never imports `@sms/*`, dashboard aliases, School CSS, Najm services or Next routing. The dashboard never reaches into a package's `src`. Keep `@sms/contracts` independent of all workspaces. Test compatibility in the adapter.
- **One editor instance owns its transient state.** Selection, pending styles, composition, history, focus, listeners and menus belong to one mounted editor. Hosts supply locale, theme tokens, capabilities, image handling, save status and actions. School keeps its existing provider and translation catalog.
- **Product policy lives in the host.** The engine understands ordinary text, pictures, tables, layout and registered extensions. School decides what a question means, who can edit it, which outputs include answers, and when a paper can be published. The generic editor never infers an exam from a title or the presence of a score.
- **Keep the current editing technology.** Reuse the working text, selection and layout code. Evaluate a replacement only against a reproducible limitation. No new rich-text framework, hosted converter, AI dependency or collaborative editing service is required for this extraction.

## E0. Protect the current editor

**Status** — Recorded 2026-12-20. The papers, what they give and how to compare are in the [baseline guide](../../../apps/dashboard/tests/features/Exams/baseline/README.md). No editor code changed.

- **Source** — Commit `4f2c5c82` with the uncommitted Step 18 corrections and Step 19. Fingerprint `dff8fbfb73fb41e4`: the SHA-256, first 16 characters, of the files under `features/Exams/paper` joined in path order, without carriage returns. If it differs, the editor has changed since: compare before moving code.
- **One change since** — The nested-bracket fix in `writingMath.ts`, described under E1, makes the fingerprint `4ea827aa676a2c89`. With the old file put back it is the recorded one. The recorded results are unchanged.
- **Six papers** — Each is opened as an exam and as an assessment, in development and production builds.
- **Before extraction, nothing fails** — 1,235 unit tests and the 17 browser suites of the [School checks](#school-checks) pass. `test-exam-planning-json` was not run: it needs its own database and covers planning, not this editor.
- **The comparison was itself tested** — A lost bold, a changed mark and a dropped page break each make it fail.
- **Speed** — Opening a paper took from 718 to 1,188 ms over four runs on the same code. Repeat a run before calling a slowdown. A selection step already takes one screen frame, so the check shows a loss there, never a gain.

**Not covered by the recording** — The school's own fonts, which the test pages replace with the computer's. The owner check below prints with the real ones.

Start from the current working tree, including the Step 18 recognition corrections and Step 19 move controls. Keep any ongoing teacher-facing work separate from mechanical moves. Record the baseline commit and any uncommitted changes used by the tests.

1. Collect small, anonymized examples from the existing exam fixtures. Include an older paper without free writing, a mixed draft, a read-only published copy, a bilingual paper with equations, a long merged table with pictures and a paper with sub-questions and points. Run each applicable case for exams and assessments.
2. Capture ordered content, original IDs, relationships, point totals, editor page breaks, pupil and key text, conversion notices and selected page screenshots. Record the parser tokens and offsets for the synthetic E1 expressions. Compare normalized content and layout, since generated archive metadata and PDF bytes may differ.
3. Record bundle size, time to open, typing latency in the 100-row table, selection over 120 blocks and import time for a fixed DOCX. Record browser, fonts, viewport and machine. Use the same setup after a move and investigate any reproducible slowdown.
4. Retain the [regression matrix](#regression-matrix). Run the affected cases before and after moving code. Record a pre-existing failure separately so the extraction cannot hide it.

**Owner check** — Save a marked bilingual paper and print the pupil and answer-key copies. Keep those two files as the comparison pair in School. The developer can start E1 with synthetic cases while the owner checks them.

## E1. Extract one working module

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `994296d`. Not pushed, merged or published. School still runs its own copy.

- **What it holds** — `mathTokens` with `MathToken` and `MathPart`, from `writingMath.ts` at `e0747f37`. Expressions, Arabic ordering and equation writing stay in School for now.
- **Same results** — It gives the E0 tokens and offsets, and the same answer as School's copy on 400,000 random texts.
- **One flaw fixed in both copies** — Nested brackets were read twice at each level, so the time doubled with every level: 20 levels took about 0.2 s and 30 would have frozen the page for minutes. The package and School's copy now read each group once, with the same results. A test in each holds 60 levels or more to under a second.
- **Not publishable by accident** — The package is `private`, and `publish:all` now skips private packages. The API snapshot skips them too, so the package's own tests pin its exports. Remove `private` and refresh the snapshot in E9.
- **Guards** — A browser or runtime global, React or a School import in the root entry fails its typecheck or its tests. The built package is tested installed by name outside the repository.
- **Najm's own tests** — Every package's tests pass, run one at a time. `bun run test` itself stops at its build step on the owner's computer, whatever the branch: `better-sqlite3` was installed there without its compiled file, which `theme-studio` needs. Stop School's dev server first, or one `najm-cors` test fails: both use port 3102.

**First Najm pull request.** Create `packages/najm-editor` and expose the portable math parser from [writingMath.ts](../../../apps/dashboard/src/features/Exams/paper/config/writingMath.ts) through the package root. Keep the existing School implementation running until E10. Limit the first change to the package skeleton, math, tests and workspace registration.

1. Add an ESM manifest, TypeScript configuration, `tsup.config.ts`, `src/index.ts`, `test/`, README and changelog. Define package scripts for `build`, `typecheck`, `test` and `lint`. Build the root with declarations into `dist`. Start with `mathTokens` and its `MathToken` and `MathPart` types. Keep guided-question figure rules in School's `paperMath.ts`.
2. Register `najm-editor` in Najm's `scripts/workspaces.ts` under `PACKAGE_TARGETS`. Check that the sequential test list includes it exactly once. Add root TypeScript paths for the supported imports and a project reference if the package uses composite builds. Refresh Najm's `bun.lock` with Bun. Keep the editor independent of the server aggregate `najm-api`.
3. Add import checks that reject School dependencies, React, DOM types and browser globals in the root. Compile its public declarations in a TypeScript consumer without DOM or React types. Test the built output so source aliases cannot conceal bad exports.
4. Use synthetic math cases including `3/4`, `(x+1)/2`, `س^2 + 5`, `12 - 5`, `١/٢` and `2025 - 2026`. Compare tokens, offsets and preserved characters with E0. Leave tests for React markup, Arabic ordering, equation editing and Word conversion at their integration boundaries.
5. Update Najm's public API snapshot with `bun run api:snapshot` when the public surface changes. Review the diff in `docs/api/public-api.snapshot.json`. The current checker reads root `src/index.ts` exports and skips private packages. Add explicit subpath and declaration tests as entries land. Keep publishing a separate decision.

**Exit check** — Run the [Najm checks](#najm-checks) and import the built package by name in a headless Bun fixture. Verify the root loads without browser globals. No School dependency, UI, database or save-format changes are needed for this step.

## E2. Define the document and School adapter

**Status** — Built 2026-12-20. The document is on the Najm branch `feat/najm-editor`, at `b1fe4b6`, not pushed. School's expected mapping is in the [baseline](../../../apps/dashboard/tests/features/Exams/baseline/README.md#the-mapping-to-najm-editor). No School screen uses either.

- **In Najm** — Schema version 1 with its checks, opening, saving, upgrades and copying. The package README describes it. A later schema is handed back unread, to the character.
- **In School** — Each E0 paper as a document, with its gaps and points, and eleven changes as today's code makes them: moves, deletions and copies. The six documents were opened and saved again by the built package without a difference.
- **Questions and parts are references** — A `school.question` block holds only the question's ID, and a `school.part` only the part's. No prompt, answer or mark reaches the document, its history or its clipboard. E10 reads them from the paper.
- **Block IDs name their kind** — `free:`, `part:` and `q:`, since a question may share its ID with a text.
- **Still in the paper alone** — Its general text size, line spacing and numbering. Since E3 a document can set its own font and size. School keeps the paper's and passes them to the editor as style variables, so the recorded mapping stands.
- **Left for later steps** — The package names the blocks it does not know and refuses an edit that drops one. Refusing a printout or a Word file that would drop one comes with E6 and E7.
- **Rule for the format** — Any new field takes a new schema version. Until the first release, version 1 may still change.

### Portable document

Use a small, ordered, serializable model. Begin with the current paragraph and run representation. Keep page breaks in paragraph layout and equations in reversible text notation. New blocks need a demonstrated use case.

```json
{
  "schemaVersion": 1,
  "language": "fr",
  "page": { "size": "A4", "orientation": "portrait" },
  "blocks": [
    { "id": "p1", "kind": "text", "paragraphs": ["Objet de la réunion"] },
    {
      "id": "p2",
      "kind": "text",
      "paragraphs": ["مرحبا بكم"],
      "layout": [{ "index": 0, "direction": "rtl", "align": "right" }]
    }
  ]
}
```

- Define `text`, `table`, `image` and `extension` blocks. Keep stable block IDs, ordered non-overlapping UTF-16 style ranges, paragraph indexes, rich cell content, merged-cell ownership, image size, crop and wrapping. Preserve the existing distinction between paragraph separators and soft breaks in editing offsets. Move the caret by grapheme.
- Supply a page description with physical dimensions, margins, running header, footer and page numbers. Preserve the current A4 defaults through the School adapter. Use millimetres for page geometry and points for type. Confine CSS pixel and Word unit conversions to their boundaries.
- Give extensions a namespaced type, payload version and validated JSON payload. Allow namespaced paragraph annotations for things like a score. Host code supplies allowed types, content limits, asset resolution and ID creation. Use explicit JSON values, never executable plugin code or React elements.
- Validate persisted input, pasted content, commands and extension payloads. Return errors with a block ID or field path. Unsupported future versions open in a safe read-only state with the original bytes retained. Preserve unknown blocks unchanged and prevent destructive export or edits that would drop them.
- Keep schema version, document revision, undo history and package version separate. Future migrations are pure, sequential and covered by examples. Save the upgraded document only after a successful user change or explicit migration.

### School adapter

In E2, write expected input and output fixtures in School using the current code. Use a synthetic custom block to exercise the extension contract in Najm. In E10, implement the following operations under `paper/adapter/` against the published package. Map the [existing contract](../../../packages/contracts/src/examPaper.ts) using [paperUnits()](../../../apps/dashboard/src/features/Exams/paper/config/paperSpan.ts) and the ordering rules in `paperFreeText.ts`. The functions below are proposed interfaces.

| Operation | Required behavior |
| --- | --- |
| `toDocument(paper)` | Walk the gaps in reading order. Map text, tables and images to regular blocks. Represent part titles, guided questions and ruled answer areas as School extensions. Map paragraph points to annotations. Keep the original paper as host context. |
| `applyDocumentChange(paper, change)` | Check that the change belongs to the current revision. Rebuild affected gaps and validate the candidate before committing. Preserve untouched header, reading text, keys, metadata and unknown fields. |
| `toOutput(paper, audience)` | Build an explicit pupil or authorized answer-key view before rendering, copying or exporting. Keep private answers outside the generic output and clipboard data. |

For example, a paragraph before question Q1 in part A has `partId = A` and `beforeQuestionId = Q1`. Moving it to the end of A changes only the second reference to `null`. Content before all parts has both references null. When a question disappears, reattach the preceding gap to the next question in the same part or the part's end. Preserve the order of all blocks in the gap.

Keep part and question IDs stable on edits and moves. On copy, assign fresh IDs and remap choice keys, sub-question relationships and asset references. Namespace editor IDs by kind if existing School IDs collide. Treat a group as a unit when movement would otherwise reparent a sub-question. Keep the exam header and reading text outside body selection as today.

**Exit check** — In Najm, validate, serialize and reload a bilingual document with a custom block, preserving its content and IDs. Reject malformed ranges and exercise a newer schema and a missing extension. In School, record expected ordering, gap references, scores and output for each E0 case. Keep the projection and reconstruction checks for E10.

## E3. Edit a letter outside School

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `8f959d1`. Not pushed, merged or published. The package README describes the editor's props, keys and style variables.

- **What it does** — Writes and formats texts, with undo, redo, input methods, plain copy and paste, and a read-only view. Tables and pictures are drawn, not edited. A block of another app shows a placeholder.
- **Same text editing** — Typing, formatting and page breaks gave the same result as School's `writingFormat.ts` on 150,000 random edits of each kind.
- **Exit check** — Passes in the playground in development, and in a production build of a separate Next app holding the packed package and the same page.
- **Browser checks** — `test:browser` drives the built package in Chromium: 23 checks, with React 18.2 and 19.
- **Speed** — About 1.4 ms for a typed letter, with 190 texts and a 100-row table, on the owner's computer.
- **The playground's own production build fails** — On a type error in its `AuthToolsController.ts`, which this work does not touch. The editor page compiles there.
- **Not tried** — A real phone, a real Arabic keyboard, Firefox and Safari. The input-method checks are simulated in Chromium.
- **Left for later steps** — Rich copy and paste, selections across blocks and turning mathematics off (E4), editing tables and pictures (E5), pages, headers, footers and printing (E6), the ribbon and the host's own blocks on the sheet (E8).

Add `src/react/index.tsx` and `src/styles.css` to `najm-editor`. In Najm's existing `apps/playground`, declare `najm-editor` as a workspace dependency and add an example using public imports and a local fixture. The example itself needs no auth, database, School services or app provider. Start with a paragraph, a few formatting controls, undo, redo and JSON download and reopen. Add the full ribbon in E8.

Emit an ESM client entry with its `'use client'` directive intact. Externalize React and React DOM, declare them as optional peers with tested version ranges, and supply them in the playground. Ship CSS and its declaration under `dist`, mark the stylesheet as a side effect and test a production build with the styles present. Keep the root and Word entry free of client directives.

The host owns the accepted document. The proposed `onChange(nextDocument, change)` callback receives the candidate first. Its second argument contains the operation, base revision and mapped selection for adapters. Returning `false` synchronously rejects the change and preserves history and selection. A simple app can pass its React setter directly. Remote persistence happens separately after acceptance. This example shows the target API after E8.

```tsx
'use client';

import { createDocument } from 'najm-editor';
import { NDocumentEditor } from 'najm-editor/react';
import 'najm-editor/styles.css';
import { useState } from 'react';

export function LetterEditor() {
  const [value, setValue] = useState(() => createDocument({ language: 'fr' }));
  return (
    <NDocumentEditor
      value={value}
      onChange={setValue}
      ribbon
      locale="fr"
      readOnly={false}
    />
  );
}
```

- Extract the editable field and text renderer from `FreeWriting.tsx` and `WritingText.tsx`. Keep browser selection mapping and input events in React. Put pure formatting and position changes in core. Use the same text renderer in table cells and print.
- Replace module-wide targets and mutable references in `styleTarget.ts`, `FreeTable.tsx` and `spanClipboard.ts` with instance-owned state. Register listeners on mount, remove them on unmount and restore the active target after a Strict Mode remount. Scope DOM queries, keyboard shortcuts, clipboard and CSS highlights to their editor.
- Keep UI locale, document language and paragraph direction independent. Provide a small default message set and an override interface. School maps messages to its existing en/fr/ar/es catalog. Reuse the host's existing theme and UI primitives through tokens and slots without mounting another application provider.
- Expose a read-only viewer that uses the same document and rendering pipeline. It permits search, selection, copy and print according to host permissions. Disable mutation through keyboard, paste, drag, menus and programmatic commands.

**Exit check** — Show two editors side by side with the same sample block IDs. Bold a word in one and type Arabic in the other. Verify independent focus, shortcuts and undo. Reload the letter from JSON, then view it read-only. No School endpoint or stylesheet should be required.

## E4. Share editing commands and history

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `6dc6a34`. Not pushed, merged or published. The package README describes the commands, selections, pasting and saving.

- **What it does** — One selection over texts, tables, pictures and a host's blocks, by mouse, keys and touch. Typing, formatting, cutting and pasting act on all of it as one step. Rich copy and paste, find and replace, indentation, line spacing, autosave, and undo kept between sessions. The host can keep the undo steps itself or turn mathematics off.
- **Same results as School** — On 60,000 random documents, selecting, deleting, typing over, formatting, copying and pasting matched `paperSpan.ts`. Fourteen clipboard samples, one recorded from Word, read the same as in `writingPaste.ts`. Two differences are intended: a table's cells start at the left or right instead of the centre, and fonts keep their own names.
- **Exit check** — Passes in the playground in development, all seven parts. A production build was not repeated for this step.
- **Browser checks** — `test:browser` has 38 checks, with React 18.2 and 19.
- **Speed** — About 2.3 ms for a typed letter, with 190 texts and a 100-row table, on the owner's computer.
- **Copies between tabs** — Words, tables and pictures come through. A host's own blocks are kept only within one page, for half an hour.
- **Not tried** — A paste straight from the Word program, a real phone, a real Arabic keyboard, Firefox and Safari.
- **Left for later steps** — Typing in cells, and tools for tables and pictures (E5). Connecting `useExamPaperEditor.ts` to the host-driven undo (E11).

1. Split pure text and paragraph operations from `writingFormat.ts`, `equation.ts`, `paperFind.ts` and `paperSpan.ts`. Keep score parsing, exam-wide search scope, question conversion and point redistribution in School. Make the mathematical notation feature configurable for ordinary prose.
2. Give each command a document revision, selection and operation. A result contains the new document, mapped selection and history grouping, or a refusal with a reason. Support caret, text range, whole object, rectangular cell range and ranges across blocks. Positions use durable block IDs and offsets, never a page number or DOM node.
3. Add formatting, lists, indentation, line spacing, title styles, find/replace, cut, paste and typing over a selection. Preserve direction and selection through toolbar focus, composition, mobile keyboards and reflow. Let the host define atomic behavior for custom blocks.
4. Make clipboard changes atomic. Split the Word HTML and RTF handling in `writingPaste.ts` and `wordPictures.ts` from browser clipboard access. Rich paste must work before loading `najm-editor/docx`. Decode and check size, unsupported content, image availability and confirmation before replacing a selection. On cancellation, failure or a stale asynchronous result, preserve the document and history. Paste as plain text bypasses rich clipboard restoration. Use explicit, short-lived internal references for rich copies. Never restore hidden data from equal plain text alone.
5. Extract history as a pure reducer. The standalone editor uses the reducer by default. In School, connect host-driven undo and redo to `useExamPaperEditor.ts` and disable the internal stack. Record the whole accepted paper change so one undo also restores questions and marks. Keep the current School defaults of 40 steps, one-second typing groups, 500 ms autosave delay and three-second maximum wait configurable outside core.
6. Keep persistent undo in a host adapter. Scope stored state to the app, account, document owner, document ID and saved revision. Reject stale or incompatible history. Avoid storing the same image bytes in every step. Preserve dirty edits and expose retry after a failed save. A late save acknowledgement cannot mark newer edits saved.

**Exit check** — Select from a French paragraph to an Arabic paragraph in another block. Replace, undo and redo once each. Cancel a rich paste and retry with valid formatted text. Simulate a rejected edit, a failed save and a late response in the playground. Verify the dirty document remains available for retry. Test focused formatting on the first keystroke and Arabic text composition.

## E5. Share tables, images and movement

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `3d695c5`. Not pushed, merged or published. The package README describes the tools, keys, commands and picture storage.

- **What it does** — Tables are inserted and changed: rows, columns, merged cells, header row, sizes, shading and borders. Each cell is written in as a text is, with pictures over and under its words. Pictures are inserted, sized, set beside words and cropped. Tables, pictures, a host's blocks and paragraphs move by dragging or by keys. Each drag is one step, and Escape gives it up.
- **Pictures** — `loadAsset` gives the bytes and the size, or fails before an export. `storePicture` and `releasePicture` let a host keep its own files: one is released only when neither the document nor a step to undo holds it. `blob:` and `file:` addresses are refused. A picture that cannot be shown says so and cannot be cropped.
- **Same results as School** — On about 18,000 random tables and 60,000 random documents, table changes, pictures in cells and moves matched School's own functions. Sizing and cropping a picture on the page have their own tests, not this comparison. One difference is intended: after moving the last paragraphs of a text, the selection no longer ends one character past it.
- **Exit check** — Passes in the playground in development, down to the first letter after undo and reopening. The page boundary waits for E6, and the School part with its points for E11.
- **Browser checks** — `test:browser` has 51 checks, with React 18.2 and 19.
- **Speed** — About 4 ms for a letter typed in a cell, with 190 texts and a 100-row table, on the owner's computer.
- **Not tried** — A real phone or tablet (touch is simulated), Firefox and Safari. A production build was not repeated for this step.
- **Left for later steps** — Repeated header rows and tables cut between pages (E6). Ruled and dotted answer spaces, and question boundaries when moving, stay in School (E11).

| Source today | Extract | Leave in School |
| --- | --- | --- |
| `freeTable.ts`, `tableWriting.ts`, `FreeTable.tsx` | Table structure, cell text, lists, alignment, merges, repeat headers, shading, widths, heights, pictures and selection | School limits and mapping to stored rows and formats |
| `freeImage.ts`, `paperImage.ts`, `FreeImage.tsx` | Inline and wrapped pictures, placement, resize, crop, aspect ratio, browser image preparation | School storage and request budgets, logos, question pictures and answer-choice images |
| `paperMove.ts`, `blockDrag.tsx`, `ObjectTools.tsx` | Move and resize commands, insertion indicators, pointer capture, keyboard actions, touch handles | Allowed question boundaries, moving a prompt with its answer area and the Plan panel |
| `freeLines.ts`, `FreeLines.ts` | Reusable size and drag primitives | Ruled or dotted answer spaces, answer counts and marking rules |

Define an asset interface for resolving a reference to bytes and dimensions, accepting a new asset and releasing transient resources. Support self-contained local documents first. School can continue encoding images as it does today. Never persist object URLs, file handles or expiring credentials. Retain assets still referenced by undo or redo. If an asset cannot be resolved, show a clear failure before a destructive change or export.

**Exit check** — In the letter, create a bilingual table with a merged header, formatted cells, an equation and pictures above and below the same text. Drag it between paragraphs. Resize a column by keyboard and a picture by touch. Repeat the E4 selection across the table and test cancellation of an unsupported image paste. Undo, save and reopen. Repeat across a page boundary in E6 and inside a School part with a nearby question in E11. Confirm IDs, text, images and points are unchanged.

## E6. Share pagination and printing

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `9156dd5`. Not pushed, merged or published. The package README describes the pages, the print view and their props.

- **What it does** — The editor shows the sheets as they print. Texts are cut between two lines, tables between two rows with their header repeated. On a phone it stays one reflowing sheet. `NDocumentPages` shows the same pages without an editor, and both print them. Page setup changes size, orientation, margins, running lines and page numbers in one step to undo.
- **One layout** — A hidden copy of the document is measured once, and the editor, the preview and the paper all draw that result. Laying out pages again changes no text or id and leaves no step to undo.
- **What does not fit** — An object taller than a page is reported with its page and a button to show it. Printing asks first about it, about a picture that cannot be shown, and about a block the host does not draw.
- **Same rules as School** — On 600,000 random documents, the cuts matched School's own `paginate`.
- **Exit check** — Passes in the playground in development: a letter, and a bilingual test report in A4, in A4 landscape with another font, and in A5. The PDF has the preview's pages, with every word compared within 0.8 px and the Arabic in its place. The PDFs were made from the print frame by Chromium, not through the printer window. E5's table check across a page boundary passes too.
- **Browser checks** — `test:browser` has 59 checks, with React 18.2 and 19.
- **Speed** — About 3 to 10 ms for a letter typed in a six-page document. 24 ms in a cell of a 100-row table in a 25-page document, on the owner's computer.
- **Fixed from E5** — Escape during a drag could leave the caret in another cell once the button was released, on a slow computer.
- **Not tried** — A printout on paper, a real phone or tablet, Firefox and Safari. A production build was not repeated for this step.
- **Left for later steps** — Hosts drawing their own blocks on the pages (E8). School's page frame, its audiences and its E0 printouts (E11).

Separate the calculations from the browser. `paperPages.ts` currently contains both. Move pagination over measured rectangles, row ranges and page-room calculations into core. Keep font loading, image readiness, DOM measurement, resize observers and print-frame management in React.

- Split `paperPage.ts`, `paperLayout.ts`, `paperDocument.ts` and `PaperPreview.tsx` by responsibility. Convert rules such as keeping a part title with its first question into generic layout hints supplied by the extension. Scope every editor style to its root and load the same fonts in preview and print.
- Use a single page specification for editing, measurement, print and DOCX. Page slices are derived views. Reflow must never insert text, change IDs or create an undo step. Recompute after font, image, margin, orientation or content changes. Keep zoom separate from physical output size.
- Cover manual breaks, repeating headers, row splits, long paragraphs, wrapped images, page numbers and bilingual running text. Report an object that cannot fit on one page with its location and a way to resize or split it. Never crop it silently.
- Expose a print view and browser print action. PDF acceptance uses the browser print pipeline. Server-side PDF rendering would be a separate adapter. School supplies page decorations and a sanitized document for each audience.

**Exit check** — Compare the letter preview with PDF page count, reading order, rendered bounds and extracted text at fixed fonts and page size. Repeat with E0 School outputs at E11. Every paragraph appears once apart from intentional repeating elements. Preview and PDF agree. No editing controls, placeholder text or hidden key content appear on pupil pages.

## E7. Extract local Word conversion

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `dc55c43`. Not pushed, merged or published. The package README has the compatibility table, with examples of what is kept, simplified, left out and refused.

- **What it does** — `importDocx` reads a `.docx` as a proposed document with notices. `exportDocx` writes a document as one. Both run in a browser or a script, report progress and can be stopped. The application shows the proposal, then replaces its document or inserts the blocks in one step to undo. Cancelling or a file that cannot be read changes nothing.
- **Nothing guessed** — « Classe » and « (2 pts) » stay ordinary words. School's header, scoring and exercise recognition stay in School for E10 and E11.
- **Refused with a reason** — Legacy `.doc` (the message says to save it as `.docx` in Word), password, macros, damaged files, and files past the limits.
- **Exit check** — Passes in the playground in development. A French and an Arabic letter, changed in real Word, went through import, edit, export and reimport over three rounds with the same content and layout, each word within 0.1 px. A six-page bilingual report did one round. With the network cut after the conversion was loaded, opening, previewing, cancelling, stopping and saving made no request.
- **Other checks** — 220 package tests, the 59 browser checks with React 18.2 and 19, and the E4 to E6 exit checks. 400 random documents were the same after two rounds.
- **Opened in desktop Word, apart from the automated checks** — The files open, edit, save and print without a complaint. Word breaks lines by its own rules, and leaves no gap between a table and the picture after it.
- **Changes without a notice** — Two texts in a row come back as one, without the 1.5 mm between them.
- **Seen once** — A browser check with React 18 failed once while other work ran, then passed in every later run. The likely cause, two quick Ctrl+A, is fixed, but the failure could not be made to happen again.
- **Not tried** — Word on Mac or online, LibreOffice, Google Docs, a real phone, Firefox and Safari. A production build was not repeated.
- **Left for later steps** — Word handlers for a host's own blocks, since added in E8. Pupil and key separation over School's own exports (E10 and E11).

Expose both conversion functions from `src/docx/index.ts` through `najm-editor/docx`. Accept bytes and return data without requiring React, a browser file picker or a network connection. Wire the optional Word actions in the host with a dynamic import.

```ts
export async function previewWordFile(bytes: Uint8Array) {
  const { importDocx } = await import('najm-editor/docx');
  return importDocx(bytes);
}
```

The proposed `importDocx(bytes, options?)` resolves to a document, assets and notices. Its counterpart `exportDocx(document, options?)` resolves assets and returns bytes and notices. The host supplies the file picker, download, preview and decision to apply the result. The first file format is `.docx`. Explain how to save a legacy `.doc` file as `.docx` when one is selected.

1. Move ZIP/XML handling, common styles, numbering, drawing relationships and math from `docxPackage.ts`, `docxMath.ts` and `docxWriting.ts`. Parameterize the limits and geometry in `docxLayout.ts`. Separate generic export from the question and key rendering in `paperDocx.ts`. Keep the mapping into paper gaps and the School limits from `paperWordImport.ts` in the adapter.
2. Return a proposed document, referenced media and structured notices with kind, severity, location and possible action. Preview is read-only. Confirming insert or replace creates one transaction. Cancelling, refusing or decoding an invalid file leaves the original and its history intact. Provide progress and cancellation for long conversions.
3. Keep School's header detection, ministry vocabulary, answer-key detection, scoring styles, answer lines, exercise recognition and AI-assisted workflows in the School adapter. A business letter mentioning « Classe » must retain its heading. The generic importer treats « (2 pts) » as text. School still reads its own tagged scores.
4. Preserve rich cell content, merged and nested tables, images, framed paragraphs, lists, page settings, sections and equations to the extent the model supports them. Keep a compatibility table with examples of exact, simplified and unsupported features. For example, explain how a mixed-orientation document is handled when the editor supports a single orientation. Avoid promises of pixel-identical Word output.
5. Keep compressed and expanded file limits, entry counts, XML depth, decode budgets and image dimension limits enforced before expensive work. Ignore external references, reject unsupported active, encrypted or corrupt files, and never fetch linked media automatically. Sanitize paste and preview content. Keep native files and extracted content local unless the host explicitly saves an accepted edit.
6. Preserve public and private output separation before generating text, HTML, media and diagram bytes. Inspect the whole pupil archive, including media and metadata. Ensure correct-choice IDs, answer markers and hidden key text cannot be recovered from exported content.

**Exit check** — Run French and Arabic Word-edited fixtures through import, edit, export and reimport twice. Compare semantic content, layout and notices. Repeat on the letter with School extensions absent. Capture requests while opening, previewing and cancelling. No document content should leave the browser. Record any differences found by opening the generated files in desktop Word separately from automated checks.

## E8. Extract the ribbon and extension API

**Status** — Built 2026-12-20 on the Najm branch `feat/najm-editor`, at `ce691b4`. Not pushed, merged or published. The package README describes the ribbon, the extension API and the Word handlers.

- **Ribbon** — `ribbon` on `NDocumentEditor`: Home, Insert and Layout tabs over two rows of named groups, a tab of its own for a selected table, picture or host block, folding with Ctrl+F1, groups put in a menu when there is no room, and one sideways row under 600 pixels. Alt+F10, the arrows, Home, End and Escape move through it, mirrored in Arabic. The small bar stays the default, and `toolbar` still takes the host's own controls.
- **Extensions** — `extensions` on `NDocumentEditor` and `NDocumentPages`, one list per editor. A block's view has edit, read and print modes and changes its data as one step to undo. Its tools go on a tab, with keys. Duplicate types or tools, missing definitions and keys already taken are refused together, before anything is drawn. Without its view a block shows its words or a placeholder, and its data is never changed. A document cannot bring code. The headless side is the `extension` command and a definition's `place`.
- **Word** — Optional handlers for each block type write it as its own table or text. When asked, they also keep its data in the file. If the words were not changed in Word, the block comes back whole. If they were, the handler can read the data again, or the words stay as text with a notice. Keeping is off by default because anyone who unpacks the file can read what is kept.
- **Exit check** — Passes in the playground (`/editor/invoice`, development). The invoice's currency, sums and checks are the page's own code. It adds one Insert action (Alt+Shift+T). Its fields write the totals, each run of typing as one step. The totals look the same on screen, in the preview and in what goes to the printer. They survive a save and reopen and a JSON download and upload. Opened without the extension, the block is a placeholder whose data stays the same through edits and a save, and it draws again when the extension returns. The Word code loads only when a file is converted. In real Word, unchanged totals come back as the block, a renamed line is read back by the invoice's handler, and a changed amount stays as Word's table with a notice. The library has no invoice code; the word appears only in comments and examples.
- **Other checks** — 229 package tests, the 63 browser checks with React 18.2 and 19, and the E4 to E7 exit checks.
- **Fixed on the way** — A host's field inside its block lost focus after the first key. A view that threw took the whole editor down. A ribbon made compact on a narrow screen did not come back when widened.
- **Seen once** — One exit-check run ended with a console error whose text was hidden by my output filter. Three later runs had none.
- **Not done** — School's status bar (page and word counts) did not move: a host can draw one from `getState()` and `onPages`. The table's context-menu entries were not built: the editor has no menu of its own, and the browser's stays. Not tried in Firefox, Safari or on a real phone.

Move generic pieces of `PaperRibbon.tsx`, `ribbonTabs.tsx`, `WritingTools.tsx`, `PaperFind.tsx` and `PaperStatusBar.tsx` into React. Keep a familiar two-row desktop ribbon, collapsible groups, contextual table and picture tools, a compact phone toolbar, keyboard navigation and accessible labels. Also expose the editable surface without a ribbon for apps with their own controls.

Expose `ribbon` and `extensions` on `NDocumentEditor`. With `ribbon={false}`, support custom controls through a scoped command and selection API. Register extensions per instance. Separate pure behavior from UI and Word handlers so headless consumers need no React dependency. Start with contracts for the following responsibilities.

| Hook | Responsibility |
| --- | --- |
| Identity and validation | Unique namespaced ID, payload version, decode, migrate and validate |
| Editing | Commands, enabled state, allowed placement, selection, copy, fresh IDs, delete and undo behavior |
| Rendering | Editable and read-only views, measurement hints, print rendering and plain-text fallback |
| UI | Tab, group, button, shortcut and context menu contributions with localized accessible names |
| Exchange | Optional DOCX readers and writers, clipboard representation and explicit loss notices |

Define the pure extension contract in the root. The UI and DOCX entries accept additional handlers keyed by the same extension ID. Only load Word handlers on a conversion request. Reject duplicate IDs and conflicting shortcuts with clear diagnostics. Missing extension handlers must preserve data. Allow only registered host code to execute. A document can declare that it needs an extension, but cannot install one.

**Exit check** — Add an invoice totals block in the playground. Its app owns currency, calculation and validation. It contributes one toolbar action, renders on screen and in print, survives save and reload, and undoes in one step. Open the invoice without the extension and verify the original block remains recoverable. No library file should change to support this example.

## E9. Verify an independent installation

Prepare a release candidate in Najm. Document the quick start, four imports, supported runtime versions, optional React peers, localization, controlled editing, extension example, asset handling, print CSS and Word compatibility limits. Use synthetic examples. Confirm package ownership, licensing and the right to redistribute the extracted code and fixtures.

1. Build one ESM package with explicit `exports`, declarations for all public APIs and the stylesheet. Check the archive contains the expected `dist` files, documentation and notices. Exclude test data, local paths, credentials, unresolved workspace references and private app code.
2. Review the version, changelog, lockfile and API snapshot together. Use a clean, committed Najm candidate for the pack-only check. Record the commit, archive path and SHA-256 reported by the script. Keep the archive and its commit sidecar together.

```sh
bun scripts/publish-package.ts najm-editor --pack-only --skip-whoami
```

3. Install that one archive with Bun in isolated test directories outside both repositories. Only the release tests use an archive. Do not install it into School. Clear inherited aliases and check the following consumers in CI.

| Consumer | Required proof |
| --- | --- |
| Headless Bun script | Import `najm-editor` and `najm-editor/docx` without React, React DOM, browser globals, Najm services or School. Validate JSON and convert the bilingual fixture in both directions. |
| Minimal React app | Add compatible React peers. Load `najm-editor/react` and `najm-editor/styles.css`. Edit, save, reopen and print the letter. Test the invoice extension through public imports. No Next or Najm provider is required. |
| Browser production build | Inspect the initial bundle. Word conversion and ZIP code load only after a Word action. The editor has its styles and uses the host's single React runtime. Reject private deep imports. |
| Najm playground | Check the same examples under Next, including the client boundary, two editors, first focus, keyboard, mobile controls and scoped styles. |

**Exit check** — A developer can run the independent examples from the release guide. All four public imports resolve with correct types in the tested environments. Save the results with the candidate. This step ends before publishing.

**Status** — Candidate packed 2026-12-20 on the Najm branch `feat/najm-editor`, at `d4cb5fd`. Not pushed, merged or published. The package keeps `private: true`: making it public is E10's release decision.

- **Candidate:** `najm-editor-0.1.0.tgz`, SHA-256 `2d64d43cc1a5fa9108c187bfae340008507bf13143e316c08ad6ac18162ff805`. It was packed by `bun scripts/publish-package.ts najm-editor --pack-only --skip-whoami` from a clean worktree of that commit, which built, tested (229) and checked the public API first. It is kept with its `.commit` and `.results.json` in Najm's ignored `dist-publish/najm-editor-0.1.0-rc/`. The commit before it (`6a92f31`, only the examples' guide differs) packed the same bytes.
- **Documentation:** the package README has install, the four imports, the versions checked, localization, controlled editing, the extension example, pictures, print CSS and Word limits. `examples/README.md` is the guide to the two examples, and the README's "A release candidate" section the steps above. The README and changelog name no application.
- **Licence:** `LICENSE` (MIT, the repository's own) is in the archive. No third-party code or text was found in `src`, and the two Word fixtures carry no author or company. The owner confirmed on 2026-12-20 that the code is theirs to publish under it.
- **Archive:** `integration/consumers/run.ts` checks that it holds only `package.json`, the README, changelog, licence and `dist` (JS, types, CSS). It also checks for no workspace or file ranges, `fflate` as the only dependency, the five exports, and no local path, School name, credential or source map.
- **Consumers,** installed from that archive with Bun in temporary folders outside both repositories, with the environment cleared — all passed (`4 passed, 0 failed`):
  - A headless script on Bun 1.4 and Node 26: no React and no DOM. It validates JSON, takes the bilingual letter to Word and back, reads a file changed in Word, refuses a non-Word file, checks its types (NodeNext, no DOM types), and confirms deep imports are refused.
  - A React 19.2.4 app and a React 18.2.0 app, each built for production by Bun:
    - their types pass, and there is one React;
    - Word code is not in the first bundle and loads at "Save for Word";
    - the styles are in, scoped.
    - Driven in Chromium: write, bold, the invoice total and its field undone in one step, its action and key, save, reopen, print (the total in what is printed, no ribbon), and save for Word. At 375 px the ribbon is compact, with no sideways scroll and no console error.
- **The examples by hand from the guide:** remove the version, add the archive, run, build, serve and open. All of it worked; the guide was corrected after the first try, which looked for 0.1.0 on the registry.
- **Under Next.js:** `integration/playground/run.ts` passed twice against the playground in development. It checks the editor drawn in the first HTML then taken over, two editors with the first press in the one pressed and their own keys and undo, phone width, no editor rule outside `.najm-editor`, and the invoice block's action, undo and print.
  - **Not checked:** the playground production build. It stops on a type error in the playground's own `AuthToolsController.ts`, already on Najm's master.
  - **Known in the playground, not the editor:** about one load in two of `/editor/invoice` warns that hydration ids differ. A probe at the top of the page moves too, while the editor alone on a page hydrated cleanly 8 times out of 8. The check prints it as a note.
- **CI:** a new `editor` job (Ubuntu and Windows, Bun 1.3.14, Node 20) builds the package, runs `test:browser` and `test:consumers`, and uploads the results. It has not run yet: the branch is not pushed.
- **Not checked:** Firefox, Safari, real phones, Node 20 and 22 locally, and Word for Mac or online.

## E9.1. Stabilize before release

Added 2026-12-20 after a review of E0–E9 at `d4cb5fd`. Fix each finding with a regression test that fails without the fix. Rebuild the candidate and repeat the E9 checks.

| Finding | Fix | Regression test |
| --- | --- | --- |
| Autosave could save one document's edits with another's `save` when one component switched documents. | `useAutosave` keeps one session per document, keyed by the new `key` option. Pending edits go with the `save` given alongside them. Turning saving off flushes with the old `save`. | Browser check: A edited, then B shown with saving off or on, keyed and unkeyed, in normal and strict mode. Failed before: `B:a1`, `B:b0`. |
| A non-removable extension block could be replaced by another block reusing its id. A block that must stay last could have a paragraph inserted after it. | Kept blocks must survive with the same kind and type under their id. `place` is checked again for every host block that stood well before the change. | Two unit tests, both failing before. |
| A host changing its validation rules on the same document object left the document editable. | The session records the host it last checked against, and a different host triggers a full check. | Browser check: tighten the limits, confirm the document is marked invalid, and that typing changes nothing. |
| A Word export could silently drop an unreadable picture, even leaving the file empty. | `exportDocx` refuses with `DocxError('pictures')` unless `leaveOut` is set, as it already did for blocks. The playground asks before saving without the pictures. | Unit tests: refusal, its details, a picture-only document, and `leaveOut`. |
| `print()` on an invalid document waited for ever. | Pages rejects with `DocumentError` at once, and with `AbortError` once its pages are gone for good. The editor's `print()` returns `false`. | Browser check: an invalid document in the pages view and in the editor, pages removed mid-print, and a print under StrictMode. |
| The browser zoom check was unstable. | The test measured a grip before it was drawn. `centre()` now waits until its element is visible, and the zoom check also waits for the grip to stop moving. | Zoom check 3 runs out of 3 alone. Full suite: 66 of 66, twice on React 19 and once on React 18. |

**Status** — Done 2026-12-20 on `feat/najm-editor` at `2560263`. Not pushed, merged or published.
- **Version and changelog:** 0.2.0, because two calls behave differently (`exportDocx` on unwritable pictures, `print` on invalid documents). The changelog lists all six.
- **A bug in my own fix:** the playground showed the first print fix broke printing under React's StrictMode, which Next uses in development. Corrected, with a StrictMode test.
- **Checks:** 231 unit tests, typecheck and the API check pass. The browser suite passes in full, as do the E4–E8 exit checks and the Next playground check twice.
- **Candidate:** `najm-editor-0.2.0.tgz`, SHA-256 `5adac204a95718b03fbb8a979aa71d428850f435616b941618c4ed07ea4e5989`. It was packed from a clean worktree, passed the four independent installation checks, and is saved with its `.commit` and `.results.json` in Najm's ignored `dist-publish/najm-editor-0.2.0-rc/`.
- **Still open:** the playground production build (a type error in the playground's own `AuthToolsController.ts`), and CI not yet run.
- **Released 2026-12-20,** on the owner's word ("publish 0.2.0 and deprecate 0.1.0"):
  - The release commit `chore(editor): release 0.2.0` (`ed0113e`) dates the changelog. Local `master` was fast-forwarded to it; nothing is pushed, and `master` is 20 commits ahead of GitHub.
  - A clean worktree of it packed `najm-editor-0.2.0.tgz`, SHA-256 `f96d9b87d5f5e7164449a16458c94601fd90a202497ca219bead0a4a942715ec`, and the four installation checks passed on it.
  - `--publish-tarball` published that file. The registry's integrity `sha512-FVBiww3O…nQrhsA==` and shasum `2cb1139827bea2cd59c0d8afdca1662bcb34da08` are the archive's, and `latest` is 0.2.0.
  - 0.1.0 is deprecated with a message naming the problems and 0.2.0.
  - The headless example installed from the registry runs on Bun and Node with its types.
  - The archive, `.commit`, `.results.json` and `registry.txt` are in Najm's ignored `dist-publish/najm-editor-0.2.0/`.

## E9.2. Document switching, printing and data integrity

Added 2026-12-20 after a second review, of `najm-editor@0.2.0`. Hold School adoption until it is released. Same rule as E9.1: each fix has a test that fails without it, then the candidate is rebuilt and the E9 checks repeated.

| Finding | Fix | Regression test |
| --- | --- | --- |
| Left for B and come back to, A's older save could arrive after its newer one, which it overwrote; the editor still showed "Saved". | Inside the hook, the saves for each document `key` are queued in the order they were sent, across sessions. The README says ordering between tabs or components is the server's job, by checking revisions. | Browser check: A1 is held pending, the user goes to B and back, then writes A2. A2 waits for A1, and they are kept in that order. Failed before: A2 sent at once. |
| A print of the pupil copy could send the answer key when it was shown during preparation. | `print` captures what it was asked with: document, host, title, marks, extensions, fonts and language. Pages draws only that until the print is sent, and waits for a layout of that same document. The editor's `print()` captures the same, so its "doesn't fit" dialog prints the document it was asked for. | Browser check on the pages view and on the editor: ask for the pupil copy, then show the key. What is sent is the pupil copy, and the key shows afterwards. Failed before: the key was sent. |
| A protected block could be replaced by a version its host doesn't know. It then became locked, and undo failed. | A kept block must still be of a version its host knows. Undo and redo check the state they return to as a valid document, rather than applying the "don't touch unknown blocks" rule. Every accepted change can be undone. | Unit test for the version. Browser check: a replacement that brings in an unknown block is undone; a kept block is not replaced by an unknown version. Both failed before. |
| Word export reported only the first kind of omission, then `leaveOut: true` dropped everything. | `exportDocx` collects every omission, blocks and pictures, in one `DocxError`. `leaveOut` accepts that `detail` (`DocxOmissions`), and only what it lists is left out; anything new refuses again. The playground ties its confirmation to the document version it warned about. | Unit test: both omissions are listed together, the agreed list exports, a partial list refuses, and a document changed since refuses with the new list. Failed before. |
| Closing the editor while its print dialog was open left `print()` pending for ever. | Unmounting answers a pending print with `false`, but not on React StrictMode's fake unmount. | Browser check: the print dialog is open, the editor is removed, and the answer is `false` within 5 s. Failed before. |

**Status** — Done 2026-12-20 on `feat/najm-editor` at `fb5c656`. Not pushed, merged or published.
- **Version and changelog:** a fix release is a patch, so this is 0.2.1, not the 0.3.0 first proposed (the owner's choice: "use 0.2.1, bump last number"). The changelog lists all five fixes.
- **Checks:** 232 unit tests, typecheck and the API check pass. The browser suite passes 70 of 70, twice on React 19 and once on React 18. The E4–E8 exit checks and the Next playground check (twice) pass.
- **Released 2026-12-20 as 0.2.1:**
  - The release commit `chore(editor): release 0.2.1` (`d434a0f`) changes only the version and the changelog's date. Local `master` was fast-forwarded to it; nothing is pushed, and `master` is 22 commits ahead of GitHub.
  - A clean worktree packed `najm-editor-0.2.1.tgz`, SHA-256 `ec8f24632081707db43036654dd6eb0e1c2e28b60995fb6e621d3c14f0668521`, and the four installation checks passed on it.
  - It was published with `--publish-tarball`. The registry's integrity `sha512-JEXa611z…ODNoRw==` and shasum `245be72c28b3fd0daff5fde4cdebbaacbf610778` match the archive, and `latest` is 0.2.1.
  - 0.2.0 is deprecated, with a message naming its problems and 0.2.1.
  - The headless example installed from the registry runs on Bun and Node with its types.
  - The archive, `.commit`, `.results.json` and `registry.txt` are in Najm's ignored `dist-publish/najm-editor-0.2.1/`.
- **Choice made:** printing prints the document it was asked for, rather than cancelling when another is shown, which also covers the review's suggested cancel case. A second `print()` on the same pages while one is in progress is refused.
- **Still open:** the playground production build, and CI.

## E9.3. Document identity and persistence reliability

Added 2026-12-20 after a further review, of the published `najm-editor@0.2.1`. It found four problems still reproducible there, two of them critical. Hold School adoption, and do not start E11, until 0.2.2 is released. Same rule as E9.1: each fix has a test that fails on 0.2.1, then the candidate is rebuilt and the E9 checks repeated.

| Finding | Fix | Regression test |
| --- | --- | --- |
| 🔴 A1 pending, A2 written, then B, then A again and A3: the saves arrived A1 → A3 → A2, so A2 was kept, under "Saved". The 0.2.1 queue ordered sends, but going back to A started a new session that left A2 waiting behind A3. | A document left with something on its way is kept by its key. Come back to, it goes on with that session rather than starting anew. Every value is stamped when it is given: a save older than one already sent for the same document is not sent. With `key`, the queue and stamps are shared by every hook on the page, so a hook remounted per document is ordered too. | Browser check, with one hook and with one remounted per document: the order above ends with A3, and no A2 after it. Failed on 0.2.1: `A:a1 → A:a3 → A:a2`. |
| 🔴 Undo after switching the same editor to another document could bring the first document's content into it, when the two had the same words. | `NDocumentEditor` takes `documentId`. Another id always starts a new history, even with the same words; a paste still being read when another document is named is dropped. Without an id, a document word for word the same is still taken for the shown one, as documented for hosts that store JSON: only a name tells a copy apart. The README says to give `documentId` whenever one editor shows one document after another; the review's `key={documentId}` stays a valid workaround. | Browser check: other words; A given back as JSON keeps its steps; B named, with A's words, has nothing to undo; back to A, nothing of B's. Failed on 0.2.1 ("Même" came back in B). |
| 🟠 Agreeing to leave out one missing picture could leave out a second one like it, in the same table cell with the same words. | `leaveOut`'s list is counted, not matched as a set: two pictures alike are two. | Unit test: one lost picture agreed to, then a second like it refuses, listing both; the list of both exports. Failed on 0.2.1. |
| 🟡 An editor closed in the same moment as `print()` was called left the promise pending. | Every unanswered `print()` is noted at once, before anything is drawn, and a real unmount answers each with `false` (not StrictMode's fake one). | Browser check: `print()` then removing the editor in the same turn, on a document that fits and one that does not, answers `false` within 5 s. Failed on 0.2.1. |

**Status** — Fixed 2026-12-20 on `feat/najm-editor` at `eeaf4bd`, as the 0.2.2 candidate. Not pushed, merged or published.
- **Checks:** 233 unit tests, typecheck and the API check pass. The browser suite passes 72 of 72, twice on React 19 and once on React 18. The E4–E8 exit checks pass, as does the Next playground check (twice).
- **Candidate:** packed from a clean worktree, `najm-editor-0.2.2.tgz`, SHA-256 `819c14b065ba942919f7d45b623684cf392e7e4e3e421f1353b1f3ea327b6f40`. The four installation checks pass on it. It is in Najm's ignored `dist-publish/najm-editor-0.2.2-rc/`. Releasing adds a `chore(editor): release 0.2.2` commit that only dates the changelog, packs again from it, and repeats the checks.
- **Choices made:**
  - Without `documentId`, two documents with the same words are still taken for one. That keeps the documented promise to hosts that give back their document as JSON; only a name tells a copy apart.
  - With `key`, `useAutosave` orders a document's saves between every hook on the page: the one state the React view keeps outside an editor, besides the last copy for pasting.
- **Seen in the checks:** in about half the runs of the E8 exit check on the invoice page, React warned of a hydration mismatch. It is the known one from E9: only the `useId` prefix differs, which React derives from the playground's tree above the editor. The playground check reports it as a note.
- **Still open:** the playground's production build, CI, and the owner's E0 printouts.

## E9.4. Drafts, remounts and what belongs to one document

Added 2026-12-21 after a review of the 0.2.2 candidate (`eeaf4bd`). The four E9.3 bugs were fixed in their scenarios; five more were reproduced. Hold E10 until they are fixed. 0.2.2 was never published, so these go into the same 0.2.2. Same rule: each fix has a test that fails on `eeaf4bd`.

| Finding | Fix | Regression test |
| --- | --- | --- |
| 🔴 A1 pending, A2 typed, then B, then A opened again from the server's older copy: that copy was saved over both edits, under "Saved". | The value given when a document with something unsaved or on its way is taken up again is what was opened, not an edit: it is not saved. The hook gives back `draft`, what was written here, for the host to show. Once the host gives anything else, that is the edit saved. | Browser check, one hook and one remounted per document: the saves are `A:a1`, `A:a2`, nothing after; status `saving` then `saved`; `draft` is `a2` until the host shows it. Failed before: `a0` was saved. |
| 🔴 A hook remounted for the same document while its save was pending never heard that the save failed: `saved`, `dirty: false`, `flush()` true. | With `key`, a document's saving is one record, page-wide: a hook drawn anew takes it up, with its status, and failures are told to the hook showing it now. `flush` from the new hook sends again. | Browser check: save pending, remount, save refused: status `failed`, `dirty`; `flush` sends again and answers `true` once kept. Failed before. |
| 🟠 Page setup opened in A and applied after switching to B gave B A's header and footer. | A document taken from outside counts as a new `generation`. The editor then closes the page setup, table and crop dialogs. | Browser check: open page setup in A, show B named, the dialog is gone and B's page is its own. Failed before. |
| 🟠 An extension's `update` kept from A changed B's block with the same id. | Each `update` is bound to the generation it was made in, and answers `false` after another document is taken. B's own `update` works. | Same browser check: A's kept `update` answers `false` and B's label stays; B's own changes it. Failed before (`true`). |
| 🟠 Agreed to leave out picture 1, then on a retry picture 1 loaded and picture 2 failed: exported without asking. | Each picture left out carries `asset` (its source; for one held in the document, its length and an FNV print, never its bytes) and, in a table, `cell`. Matching uses both, still counted. | Unit test: two pictures in one cell; agreeing to the first does not cover the second when it fails later. Failed before. |

**Status** — Fixed 2026-12-21 on `feat/najm-editor` at `e002357`, still the 0.2.2 candidate. Not pushed, merged or published.
- **Checks:** 234 unit tests, typecheck and the API check pass. The browser suite passes 75 of 75, twice on React 19 and once on React 18. The E4–E8 exit checks pass, as does the Next playground check (twice). One E8 run printed the known playground hydration note (only `useId` prefixes differ).
- **Candidate:** packed from a clean worktree, `najm-editor-0.2.2.tgz`, SHA-256 `6c8cc5b3eb0a4bc799db70432f117176019edab68423eb951cbb0de7d8cd8725`; the four installation checks pass. It replaces the E9.3 candidate in Najm's `dist-publish/najm-editor-0.2.2-rc/`.
- **For School's adoption:** pass `key` (the paper's id) to `useAutosave` and show `draft` when it is set; pass `documentId` to the editor.
- **Choice made:** the hook does not merge an older server copy with the draft; it keeps saving the draft and gives it to the host to show. Merging content is the host's, as is refusing an older revision on the server.

## E9.5. Editors taken away, undo before leaving, and block identity

Added 2026-12-21 after a review of `e002357`. The five E9.4 bugs were fixed; three more were reproduced, the first two losing teachers' work. Hold E10 until they are fixed; still the unreleased 0.2.2. Same rule: each fix has a test that fails on `e002357`.

| Finding | Fix | Regression test |
| --- | --- | --- |
| 🔴 With `key={id}` and `documentId`, an async extension update started in A and finished after switching to B saved A's whole content under B, as "saved". The generation check only covered an editor reused for B. | An editor taken away refuses everything asked of it after: its session is marked detached on unmount, and a change then neither applies nor calls `onChange`. | Browser check, the same editor reused and one drawn anew per document: A's kept `update` answers `false`, the host is told nothing, B keeps its own; B's own update works. Failed before in the remount case (`true`). |
| 🔴 Typed "Original!", its save under way, Ctrl+Z back to "Original", then B: the server kept "Original!". | Leaving a document sends what is shown when a save is still on its way, even if it equals the last saved value, so the undo is saved after it. | Browser check, one hook and one remounted: saves are `A:Original!` then `A:Original`. Failed before: the second never went. |
| 🟠 Leave-out agreed for an unsupported `teacher.comment`, then an `exam.question` under the same id was left out without asking. | Each omitted block carries `type`, `version` and `content` (an FNV print of its data); matching uses all of them, still counted. | Unit test: a question under the same id, the same comment changed, and another version each stop the export again. Failed before. |

**Status** — Fixed 2026-12-21 on `feat/najm-editor` at `6860766`, still the 0.2.2 candidate. Not pushed, merged or published.
- **Checks:** 235 unit tests, typecheck and the API check pass. The browser suite passes 76 of 76, twice on React 19 and once on React 18. The E4–E8 exit checks pass, as does the Next playground check (twice). One E8 run printed the known playground hydration note (only `useId` prefixes differ).
- **Candidate:** packed from a clean worktree, `najm-editor-0.2.2.tgz`, SHA-256 `7f5da9b62bc8378cd20d6bf713c2e4764eef65e98f0864bac2cc1ad0a3067e1c`; the four installation checks pass. It replaces the earlier candidate in Najm's `dist-publish/najm-editor-0.2.2-rc/`.
- **Found while testing:** Bun's `toMatchObject` writes an asymmetric matcher into the object it checks; the export test copies an error's `detail` before asserting on it.

## E9.6. Every command of an editor gone, and saving turned off

Added 2026-12-21 after a review of `6860766`. The three E9.5 bugs were fixed; three related ones were reproduced, the first a release blocker. Still the unreleased 0.2.2; each fix has a test that fails on `6860766`.

| Finding | Fix | Regression test |
| --- | --- | --- |
| 🔴 A's handle, kept after A's editor was removed, ran `undo` through host-managed history: B received A's content and autosave said saved. The `attached` check covered changes, not the host's own steps. | One check for every command, as the review recommended: each command of the handle is wrapped, and once its editor is gone answers as having done nothing. A typed table lists every command's answer, so a new one fails to compile until it states its own. Undo and redo inside the session check too. | Browser check with host-kept steps and `key={documentId}`: the old handle's `undo`, `redo`, `insertText`, `run`, `print` and `insertPicture` all answer `false`, B is untouched and the host is told nothing; B's editor works. Failed before (`undo` true). |
| 🟠 Saving turned off during a save: the edit typed before turning it off was never sent. | Turning saving off records what is shown, with its stamp, and sends it after the save on its way. It is cleared only by a save at least as new. An edit made while saving is off is now `dirty` until `flush`, no longer `saved`. | Browser check, with and without `key`: saves are `Original!` then `Original! next`; an edit after that sends nothing and is `dirty`. Failed before. |
| 🟡 `print()` through a handle kept after its editor was removed never answered. | The same wrapper: it answers `false` at once. | The same browser check (answered within 3 s). Failed before. |

**Status** — Fixed 2026-12-21 on `feat/najm-editor` at `9c31b9d`, still the 0.2.2 candidate. Not pushed, merged or published.
- **Checks:** 235 unit tests, typecheck and the API check pass. The browser suite passes 78 of 78 on React 18 and in three of four React 19 runs. The E4–E8 exit checks pass, as does the Next playground check (twice). Both E8 runs printed only the known playground hydration note (only `useId` prefixes differ).
- **One unexplained failure:** in one full React 19 run, the E9.2 check "what is printed is what was asked" failed with "the pupil's copy, not the key". Its two halves had the same message, so which one is unknown. It was not reproduced in 15 later runs (8 alone, 5 with the other print checks, 2 full suites). The check now names its half, shows what was printed, and refuses a print left over from the check before, so a repeat will say where it came from.
- **Candidate:** packed from a clean worktree, `najm-editor-0.2.2.tgz`, SHA-256 `5b968a2775f70523537bbdfcef321470c8a6e61aef8df317df17e6882bdb79a4`; the four installation checks pass. It replaces the earlier candidate in Najm's `dist-publish/najm-editor-0.2.2-rc/`.
- **Also fixed:** with saving off, an edit was reported `saved`, so a host could let the page close without it; it is now `dirty` until `flush`.

## E9.7. A flush when saving turns off, and the print check

Added 2026-12-21 after a review of `9c31b9d`, which found the E9.6 fixes and the central command guard working, and two remaining points. The reviewer recommends E10 once they are fixed, subject to the owner's release approval.

| Finding | Fix | Regression test |
| --- | --- | --- |
| 🟠 A `flush()` on its way when saving was turned off went on to send what was typed after (`Original! offline`). | The `asked` flag that let a flush send the newest value is gone. While saving is off, only an owed value is sent: what was shown when saving turned off, or when `flush()` was called. Anything after stays `dirty` until the next `flush()`. | Browser check, with and without `key`: only `Original!` is ever sent, that flush answers `false`, the status is `dirty`; a second `flush()` sends `Original! offline`. Failed before (both sent). |
| 🟡 The E9.6 unexplained failure of "what is printed is what was asked": the reviewer found the cause. The check searched the whole printed HTML for `42`, which a style sheet's address can hold (a test server's port such as 54216). Nothing of the key was printed. | The check reads the printed body's words only. The guard against a print left over from the check before stays. | The check itself; the reviewer's own runs rejected a deliberately printed key. |

**Status** — Fixed 2026-12-21 on `feat/najm-editor` at `50b05e6`, still the 0.2.2 candidate. Not pushed, merged or published.
- **Checks:** 235 unit tests, typecheck and the API check pass. The browser suite passes 79 of 79, twice on React 19 and once on React 18. The E4–E8 exit checks pass, with no console note this time, as does the Next playground check (twice).
- **Playground:** `/editor/documents` (Najm `cd4f683`) puts the pupil's copy, the answer key and a letter in one editor to try 0.2.2 by hand; its eight scenarios were driven in a browser and pass.
- **Candidate:** packed from a clean worktree, `najm-editor-0.2.2.tgz`, SHA-256 `36fc4f76fb88a305ea937c8851050bf325294a8de3cb925e4edd715cdc666841`; the four installation checks pass. It replaces the earlier candidate in Najm's `dist-publish/najm-editor-0.2.2-rc/`.

## E10. Release and pin one version

### Najm release

Publishing requires the owner's release decision. Check that `najm-editor` is available to the intended publisher and decide the distribution channel before publishing. Use Najm's `scripts/publish-package.ts` with `--publish-tarball` for the exact E9 archive once authorized. Verify its recorded digest and source commit first. Use `--verify-published` with the released version to retrieve the registry evidence. If the candidate changes, rebuild and repeat E9.

Keep a single semantic version for all four entries. Record document schema support separately. For upgrades, test existing consumer examples against the candidate and reopen documents saved by the previous release. Document how to return to the last compatible release and retain the original bytes of unsupported documents.

**Status** — Najm release done 2026-12-20. On the owner's word ("publish it on npm like i do with najm"):
- The package was made public: `private` removed, the README and the examples' guide written for the published package, the changelog dated, and its public API added to Najm's snapshot.
- It was committed as `chore(editor): release 0.1.0` (`485eacf`), and local `master` was fast-forwarded to it. Nothing is pushed: `master` is 18 commits ahead of GitHub.
- A clean worktree of that commit packed `najm-editor-0.1.0.tgz` (SHA-256 `cc49ea9b65ad3929e0d94bf4b4606ebdce10f3544dfe9777e5a9c2fa62f33f8e`). The E9 consumer checks passed on it (`4 passed, 0 failed`).
- `--publish-tarball` published that file. `--verify-published 0.1.0` gives integrity `sha512-PNWrK1pr…iz0Dg==` and shasum `5886de88f78b5ceb21b0f64f75b72447f37660af`, the same as the archive's.
- The archive, `.commit`, `.results.json` and `registry.txt` are in Najm's ignored `dist-publish/najm-editor-0.1.0/`.
- The headless example installed from the registry runs on Bun and Node, and its types pass.

0.1.0 had the six problems [E9.1](#e91-stabilize-before-release) fixed, and 0.2.0 the five [E9.2](#e92-document-switching-printing-and-data-integrity) fixed. School pins 0.2.1. School adoption below has not started.

### School adoption

1. Use a published `X.Y.Z` version compatible with [School's pin checks](../../../scripts/tests/najm-pins.test.mjs). Set `dependencies["najm-editor"]` in the [root manifest](../../../package.json) and [dashboard manifest](../../../apps/dashboard/package.json) to that same exact version. Set `overrides["najm-editor"]` to `"$najm-editor"` in the root. Run `bun install` and review `bun.lock`. Verify a frozen install in CI.
2. Use public imports only. School needs no new workspace, dependency exemption, additional provider, Next configuration or Docker workspace link. Keep `@sms/contracts` independent. Never point School at the Najm checkout through a workspace link, a local path, copied distribution files or a tarball.
3. Start with math. Compare `mathTokens` and related results with the E0 cases. Route the covered functions through a temporary re-export in `writingMath.ts`. Check equation editing, undo and Word round trips in exams and assessments. Keep the original path until callers switch.
4. Implement the [School adapter](#school-adapter) against the installed types. Run its projection, change and output checks before connecting the editor UI. Wire scoped CSS at the dashboard's editor boundary. Verify that other dashboard pages remain unchanged.
5. If a required API is missing, keep the existing School path active. Fix it in Najm, test the new candidate and pin its published version. Maintain one implementation of each migrated function after rollout.

**Exit check** — Reconstruct every E0 paper. An untouched paper retains its IDs, missing optional fields, metadata and `version: 1`. Opening and closing triggers zero saves. Edited results pass the paper and question-bank validators, and the old editor can still reopen them. Run the [School checks](#school-checks) before enabling the new screen.

## E11. Switch School to the shared editor

Keep the current routes, permissions, teacher vocabulary and two-row ribbon. Register School extensions in the dashboard. Use the same configuration for exams and assessments, with the appropriate owner supplied by [PAPER_OWNERS](../../../apps/dashboard/src/features/Exams/paper/config/paperOwner.ts).

| School responsibility | Integration |
| --- | --- |
| Parts, questions and answer spaces | Register `school.part`, `school.question` and `school.answerArea`. Keep grouping, numbering, validation, guided question editors and answer lengths in School. |
| Marks and corrections | Register `school.points` as a paragraph annotation. Recalculate totals in School. Keep correct choices, explanations and marking data in authorized School state. |
| Teacher tools | Connect `writtenExercises.ts`, `writingQuestion.ts`, `paperReuse.ts`, the question bank, templates, reading text, school headers and the Plan panel to the public commands. Each accepted conversion or reuse is one undo step. |
| Storage and output | Keep `useExamPaperEditor.ts`, `paperUndoStore.ts`, owner APIs, save status, publish checks and access control in the dashboard. Project the allowed content for each audience before passing it to a shared renderer. |

### Integration order

Wire the read-only preview first and compare both audiences with E0. Then connect body editing, selection, history and autosave. Add teacher commands and the ribbon before switching Word and print actions. Test each change independently. Enable the new editor for teachers only when a complete paper can pass through the entire workflow.

### Rollout and recovery

1. Compare old and new projections offline on E0 fixtures. Run both renderers against the same inputs in tests. Only one editor can accept edits or save in a live session.
2. Enable the shared editor for a selected test scope at open time. Start with drafts, then verify published and read-only paths for both owners. Confirm the old editor can reopen papers saved through the new one. Keep unsupported changes disabled until compatibility is proven.
3. Stop rollout on lost or duplicated content, wrong marks, leaked answers, saves to the wrong owner or missing printed content. Preserve pending edits, offer recovery and disable the affected output. Reopen with the previous editor after a safe save or recovery. Never overwrite a newer server draft with an older comparison copy.
4. Make the shared editor the default after both workflows pass the matrix. Rehearse rollback to the previous compatible build. Check for remaining imports and regression coverage before removing the switch, re-exports and superseded implementations. Retain old-format fixtures in CI.

**Exit check** — In both screens, open an old paper, edit a paragraph, insert a question, move a table, undo, save, reopen and publish a test copy. Verify disallowed operations remain unavailable. Compare pupil and key PDF and DOCX files. Rehearse restoring the prior build against the saved test copy.

### Remaining teacher features

[Steps 20 and 21](../../plans/EXAM-PAPER-FREE-WRITING-PLAN.md#steps-2021-next-improvements) remain separate proposals. Neither blocks extraction.

- **Step 20 · Versions.** The host owns durable snapshots, authorization, retention and restore. This needs its own School migration. A generic interface can accept two documents for comparison and let the host restore a revision as a new save. Preserve the current revision before restoring. Keep ordinary undo independent.
- **Step 21 · Full-screen writing.** Add optional chrome controls to the React editor. Let School hide its surrounding navigation. Keep tools available on demand, provide a visible exit and Escape, and restore focus, selection and scroll position.

## Regression matrix

Run applicable rows after each extraction. Run all portable cases on the E9 candidate. Run the complete matrix with both School workflows against the published pin before E11 rollout. Record the fixture, environment, result and any known difference for each row.

| Area | Cases that must survive |
| --- | --- |
| First keystroke and Word paste | New draft in development and production, toolbar visible on focus, Ctrl+B/I/U, pasted underline starts at the word, Arabic direction stays local, one undo removes the paste |
| Editing and recovery | Two editors, composition, keyboard and phone controls, find/replace, failed save, late acknowledgement, stale undo, read-only commands and reopening |
| Tables and selection · Steps 15–16 | Styled bilingual cells, merged ranges, selection across blocks and pages, paste cancellation, undo and reload with images intact |
| Word layout · Step 17 | Nested tables, framed text, numbering, equations, image positions, repeat headers, explicit loss reports, invalid and oversized files |
| School recognition · Step 18 | A)/B) choices and sub-questions, `x/2`, `(x+1)/3` and `س/٢`, parent totals, titles over 200 characters, changed types and partial confirmation. Keep unconverted text literal. Distinguish typed asterisks from private answer markers. |
| Movement · Step 19 | Mouse, touch, keyboard, cross-page drag, Escape, resize, one undo, no duplicate objects or orphaned answer areas |
| Output and access | Both owners, published and draft states, pupil and key outputs, page counts, no leaked answers in text, clipboard, media or archive metadata |
| Portability | Letter without extensions, invoice with and without its extension, offline DOCX, headless conversion and clean packed installation |

### Najm checks

Run from the Najm repository root after E1 adds the package and its scripts. The first four commands target the editor. The last two check the repository API and integration suite.

```sh
bun run --cwd packages/najm-editor typecheck
bun run --cwd packages/najm-editor lint
bun run --cwd packages/najm-editor build
bun run --cwd packages/najm-editor test
bun run api:check
bun run test
```

Include build-output import tests for each available entry, browser tests for the playground and the E9 consumer checks. Keep the packed installation test outside the package test command because the release script runs package tests before packing.

### School checks

Run from the School repository root. Start with the affected suite. The root `test:exams` script covers server exam tests only.

```sh
bun test apps/dashboard/tests/features/Exams packages/server/tests/exams packages/server/tests/security/ExamPapers.test.ts packages/contracts/tests
bun apps/dashboard/scripts/test-exam-equation.mjs
bun apps/dashboard/scripts/test-exam-writing-focus.mjs
bun run test:boundaries
bun run db:check
bun run i18n:check
bun run typecheck
bun run lint
bun run build
```

For the remaining browser cases use `bun apps/dashboard/scripts/test-exam-<name>.mjs` with `ribbon`, `click-write`, `find`, `reuse`, `free-table`, `free-image`, `free-lines`, `free-points`, `page-setup`, `cells`, `span`, `word-layout`, `word-trip`, `exercises` and `drag`. Keep manual desktop Word and teacher checks identified separately from automated results.

### Final handoff

- **Najm** — Record the released version, tested archive, public API and supported document formats. A new consumer can build the bilingual letter and invoice from the examples.
- **School** — Record the exact dependency pin, comparison results for both owners, the previous compatible build and the rollback exercise. List any remaining Word layout differences.
- **Teacher** — Open a familiar paper, type immediately, paste styled French and Arabic text, move a table, insert a question, undo, save and print both copies. Record the owner's result separately from the developer checks.
