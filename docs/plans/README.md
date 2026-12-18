# Active plans

Reviewed 2026-10-15. Keep proposed implementation work here. Implemented work,
completed migrations and superseded drafts live in the [archive](../archive/plans/README.md).
Remaining acceptance belongs in the test guides; it does not keep an implemented
plan active. Archiving a plan does not establish deployment or close its checks.

| Plan | Work still tracked |
| --- | --- |
| [Direct Word import for exams and assessments](EXAM-PAPER-FREE-WRITING-PLAN.md) | Steps 1 to 3 (formatted DOCX import, tables and pictures, page layout and navigation) accepted 2026-12-17; Step 4 (equations and diagrams) with both reviews' fixes taken as accepted. Step 5 (editable Word export, pupil copy and answer key) with its review fixes taken as accepted. Step 6 (optional conversion of selected words to a short answer, multiple choice or operations) implemented 2026-12-17, waiting for the owner's check. The AI import of a Word file now puts back what the AI left out (paragraphs, tables, pictures) and marks questions missing words, implemented 2026-12-17, waiting for the owner's check. |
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
