# Active plans

Reviewed 2026-10-15. Keep proposed implementation work here. Implemented work,
completed migrations and superseded drafts live in the [archive](../archive/plans/README.md).
Remaining acceptance belongs in the test guides; it does not keep an implemented
plan active. Archiving a plan does not establish deployment or close its checks.

| Plan | Work still tracked |
| --- | --- |
| [Reusable document editor · `najm-editor`](REUSABLE-DOCUMENT-EDITOR-PLAN.md) | [Playwright findings and visual targets](REUSABLE-DOCUMENT-EDITOR-PLAN.md#what-playwright-showed). After the [0.2.2 release](REUSABLE-DOCUMENT-EDITOR-PLAN.md#najm-release), run the [School adapter](REUSABLE-DOCUMENT-EDITOR-PLAN.md#school-adapter) alongside [W0 in the separate Najm UI worktree](REUSABLE-DOCUMENT-EDITOR-PLAN.md#where-to-work). [E11](REUSABLE-DOCUMENT-EDITOR-PLAN.md#e11-switch-school-to-the-shared-editor) follows the approved UI release. [Extraction record](../archive/plans/REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md). |
| [Word import and editing for exams and assessments](EXAM-PAPER-FREE-WRITING-PLAN.md) | Start with [Step 0, the two-row Word-style ribbon](EXAM-PAPER-FREE-WRITING-PLAN.md#step-0-word-style-ribbon). [Step 10, page setup](EXAM-PAPER-FREE-WRITING-PLAN.md#step-10-control-page-setup), [Step 11, equations](EXAM-PAPER-FREE-WRITING-PLAN.md#step-11-edit-equations-directly), [Step 12, Word round trips](EXAM-PAPER-FREE-WRITING-PLAN.md#step-12-improve-word-round-trips), [Step 15, formatting in table cells](EXAM-PAPER-FREE-WRITING-PLAN.md#step-15-format-words-inside-table-cells), [Step 16, one selection across the paper](EXAM-PAPER-FREE-WRITING-PLAN.md#step-16-one-selection-across-the-paper), [Step 17, complex Word layouts](EXAM-PAPER-FREE-WRITING-PLAN.md#step-17-complex-word-layouts), [Step 18, exercises recognized without AI](EXAM-PAPER-FREE-WRITING-PLAN.md#step-18-exercises-recognized-without-ai), and [Step 19, drag and drop](EXAM-PAPER-FREE-WRITING-PLAN.md#step-19-drag-and-drop), await the owner's check. Steps 13 and 14 cover search and reuse. [Step 21, full-screen writing](EXAM-PAPER-FREE-WRITING-PLAN.md#step-21-full-screen-writing), is ready for the teacher walkthrough. Step 20, version history, is still proposed. |
| [Production embeddings](PRODUCTION-EMBEDDINGS-PLAN.md) | Proposed production infrastructure; not applied according to the plan. |
| [Homework](HOMEWORK-PLAN.md) | Phases 1-4 implemented 2026-11-13: homework, photo attachments, compression, limits, cleanup, parent acknowledgment, disk monitoring; backups leave the files out. Left: migrate and adopt the role defaults, the transport and browser checks, HEIC on the production image (§11.3). |
| [Massar grade sheets](MASSAR-GRADES-PLAN.md) | One-page dashboard, paper entry, due dates, acceptance locking and local migrations implemented. Left: owner visual review and real Massar checks. [Verification](../tests/massar-grades.md). |

For follow-up verification, use the [academic-year ledger](../tests/academic-year-history.md),
[Jev/router validation guide](../tests/jev-router-validation.md) and
[access-reset checklist](../tests/production-browser/access-reset.md), including
its linked full auth contract. The [archived history plan](../archive/plans/SCHOOL-ACADEMIC-YEAR-HISTORY-PLAN.md)
retains the year/ownership implementation recipe in section 0.

The [production browser execution plan](../tests/production-browser/execution-plan.md)
is a current testing work order and remains in the test guides.
