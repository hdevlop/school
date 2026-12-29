# Archived plans

Archived 2026-10-15 to remove completed migration plans and superseded drafts
from the active plan directory. These are historical implementation records;
their versions, working-tree statements and verification results describe the
recorded checkpoint. Use current source and the [active plans](../../plans/README.md)
for new work. Pending checks below are retained, not marked complete.

| Record | Reason archived and retained obligations |
| --- | --- |
| [Reusable document editor · Extraction](REUSABLE-DOCUMENT-EDITOR-EXTRACTION.md) | Editor extraction, test evidence and release history at the 21 December UI review. [The active plan](../../plans/REUSABLE-DOCUMENT-EDITOR-PLAN.md) tracks the Word-style UI and School rollout. |
| [Word import and editing, Steps 1–9](EXAM-PAPER-FREE-WRITING-STEPS-1-9.md) | Implemented through 2026-12-18. Owner checks remain for Step 6, combined AI and Word import, and Steps 7–9. The [active plan](../../plans/EXAM-PAPER-FREE-WRITING-PLAN.md) starts with the two-row ribbon. |
| [Workspace standardization v2](WORKSPACE-STRUCTURE-STANDARDIZATION-PLAN.md) | Implemented locally; Docker image, Redis-backed production runtime, HTTPS and Linux shutdown checks were still open at its checkpoint. See the [evidence index](../../evidence/workspace-standardization-v2/README.md) and current [workspace architecture](../../architecture/workspace.md). |
| [Academic-year history](SCHOOL-ACADEMIC-YEAR-HISTORY-PLAN.md) | Implemented year/ownership flow; section 0 remains the implementation reference. Remaining owner policy/review items are recorded here; checks and results remain in the [year ledger](../../tests/academic-year-history.md) and [browser checklist](../../tests/academic-year-browser-checklist.md). |
| [Jev and router](CHATBOT-JEV-ROUTER-PLAN.md) | Implemented local routing and provider cleanup; ongoing answer-quality checks belong in the [validation guide](../../tests/jev-router-validation.md). Remote deployment is not established by archiving. |
| [User access reset](USER-ACCESS-RESET-PLAN.md) | Implemented recovery flow; remaining connected/database/mail/browser checks stay in the [access-reset checklist](../../tests/production-browser/access-reset.md) and [full auth contract](../../tests/production-browser/reference/auth-contract.md). |

For the year history, use the [implemented history reference](SCHOOL-ACADEMIC-YEAR-HISTORY-PLAN.md)
and [evidence ledger](../../tests/academic-year-history.md), including
the outstanding historical-data, integrity and acceptance obligations.

## Removed records

Removed 2026-12-29 as finished or superseded; Git history keeps them (`git log --diff-filter=D -- docs/archive/plans`):
the feature config migration, owned property adoption, service validator cleanup,
workspace standardization v1, Najm config consolidation, the academic-year scope
inventory and both academic-year drafts (before ALS service properties, before year context). Connected database, API and
browser acceptance was never run for owned property adoption or the service
validator cleanup on their own.
