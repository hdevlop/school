# Active plans

Reviewed 2026-12-29. Keep proposed implementation work here. Implemented work,
completed migrations and superseded drafts live in the [archive](../archive/plans/README.md).
Remaining acceptance belongs in the test guides; it does not keep an implemented
plan active. Archiving a plan does not establish deployment or close its checks.

| Plan | Work still tracked |
| --- | --- |
| [Continuous document editing for exams and assessments](CONTINUOUS-DOCUMENT-EDITING-PLAN.md) | F1, keyboard navigation between questions, F2, editing all visible words, and F10a, protection against overwritten saves, are built. [A trial (F4a)](CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f4a-trial-two-short-answers-as-ordinary-text) showed that a question's words can be ordinary document text. Next is [selection across questions (F3)](CONTINUOUS-DOCUMENT-EDITING-PLAN.md#f3-make-editing-across-boundaries-predictable), then version history (F12a). The other steps cover optional school tools, local Word import, AI review and comparing versions. |
| [Production embeddings](PRODUCTION-EMBEDDINGS-PLAN.md) | Proposed production infrastructure; not applied according to the plan. |

For follow-up verification, use the [academic-year ledger](../tests/academic-year-history.md),
[Jev/router validation guide](../tests/jev-router-validation.md) and
[access-reset checklist](../tests/production-browser/access-reset.md), including
its linked full auth contract. The [archived history plan](../archive/plans/SCHOOL-ACADEMIC-YEAR-HISTORY-PLAN.md)
retains the year/ownership implementation recipe in section 0.

The [production browser execution plan](../tests/production-browser/execution-plan.md)
is a current testing work order and remains in the test guides.
