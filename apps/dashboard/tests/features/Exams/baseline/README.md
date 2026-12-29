# Exam editor baseline

What the exam and assessment editor gives today, recorded before its code moves
to `najm-editor`. It is step E0 of the
[reusable editor plan](../../../../../../docs/archive/plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md#e0-protect-the-current-editor).
Every paper is invented.

| Paper | Why it is here |
| --- | --- |
| `old` | Saved before free writing: none of the optional fields |
| `mixed` | Writing, a table, a picture with text beside it and answer areas, in every gap between questions |
| `published` | The same, opened by someone who may only read |
| `bilingual` | Arabic with French in it, and the mathematics `najm-editor` takes first |
| `table` | Three pages of one table: joined cells, a repeated header, pictures in cells |
| `letters` | Sub-questions, half points, numbers starting again in each part |

## The mapping to `najm-editor`

`expected/mapping/` is what School's adapter must give when it is built (E10 of
the plan), recorded from today's code by `mapping.ts`, which is not the adapter.

- One file a paper: the paper as a document, the gap each block stands in, and
  every mark. A question is there by its id alone, never its words or answers.
- `changes/`: eleven changes to a paper, with the order, words, gaps, marks and
  answer keys each leaves. New ids are written `new-1`, `new-2`, in the order
  they are met.

The Word copies for pupils and for the key, in the files beside it, are the
output the adapter must keep.

## Compare

Run from the repository root, before and after moving code.

```sh
bun test apps/dashboard/tests/features/Exams/baseline
bun apps/dashboard/scripts/test-exam-baseline.mjs          # or: … mixed
bun apps/dashboard/scripts/measure-exam-editor.mjs         # alone, nothing else running
```

- **The first** checks order, ids, gaps, points, warnings, the Word copies and
  what the importer reads back from them, and the maths tokens with their
  offsets. It is part of `bun run test:config`.
- **The second** opens every paper as an exam and as an assessment, on both
  builds. It checks each sheet's blocks, words, points, look and place (to
  0.6 mm), the print and its PDF, that the pupils' copy says no answer, that
  opening and printing save nothing, and that one letter undone gives the same
  paper back.
- **The third** compares size and speed. It prints the difference and never
  fails. Opening a paper varied from 718 to 1,188 ms over four runs on the same
  code, so run it again before believing a slowdown.

`SHOTS=<folder>` makes the second also write today's PDFs and sheets, to lay
beside the pictures in `expected/pages`.

## Record again

Only when a change is meant to change the result. Read the diff of `expected/`
line by line before committing it.

```sh
UPDATE_BASELINE=1 bun test apps/dashboard/tests/features/Exams/baseline
UPDATE_BASELINE=1 bun apps/dashboard/scripts/test-exam-baseline.mjs
bun apps/dashboard/scripts/measure-exam-editor.mjs --record
```

## Know before reading a difference

- The app's own fonts are not served to the test pages: the computer's stand in
  for them. Another computer, or a new Chrome, can move blocks without any
  change to the code. `expected/measured.json` says what it was recorded on.
- `expected/maths.json` depends on nothing of School. It is the file E1 copies
  into `najm-editor` as its test cases.
- The papers must pass the server's `examPaperDto`. A soft break is a line feed
  inside a paragraph, not U+2028.
