# CampusExam — 182-Day Engineering Delivery Roadmap

182 days is a delivery window, not a file-count target. This plan assumes a small product team, iterative reviews, a staging environment, and an examination-cell representative available for acceptance testing.

## Delivery principles
- Ship thin, testable vertical slices; do not count files as progress.
- Never use production student records in development or demos.
- Require role/permission tests for every sensitive API.
- Treat exam timing, paper confidentiality, answer-sheet integrity, and auditability as release gates.
- A feature is not done until it has acceptance criteria, tests, monitoring, documentation, and rollback notes.

## 26-week plan

| Days | Workstream | Expected outcomes |
|---|---|---|
| 1–14 | Discovery and baseline | Map current examination workflows; role matrix; grading, retention, accommodations and revaluation policy; acceptance criteria and threat model. |
| 15–28 | Identity and academic structure | Harden authentication and role checks; departments, programmes, courses, semesters, sections, subjects, academic years and student cohort design. |
| 29–42 | Faculty workload and papers | Admin subject allocations; teacher workload; question-bank metadata; paper versioning; Draft → Submitted → Review → Changes Requested → Approved. |
| 43–56 | Exam planning | Sessions, date/time windows, time zones, room capacity, accessibility, invigilation assignment and conflict checks. |
| 57–70 | Online exam engine | Server-authoritative deadlines, question pools, autosave, reconnect recovery, idempotent submission and receipt. |
| 71–84 | Tablet handwriting | Stylus/touch writing, page navigation, autosave, retry and finalization lock; private object storage for production. |
| 85–98 | Evaluation | Anonymous marking where policy requires it, rubrics, second marking, discrepancy thresholds and immutable mark-change audit. |
| 99–112 | Results and revaluation | Configurable grade bands; Draft → Moderated → Approved → Published; versioned results and revaluation lifecycle. |
| 113–126 | Student services | Timetable, hall ticket, notices, notification preferences, email delivery/retries and revaluation tracking. |
| 127–140 | Reporting and analytics | Pass percentage, grade distribution, subject analysis, formula-safe CSV export and reconciliation. |
| 141–154 | Security and reliability | Strict CORS, secrets management, rate limits, backup/restore rehearsal, retention, indexes, dependency scan and observability. |
| 155–168 | UAT and performance | Role-by-role UAT, concurrency testing, network-loss recovery, accessibility and tablet/browser matrix. |
| 169–182 | Pilot and release | Pilot one department, reconcile records, train staff, prepare rollback and make go/no-go decision. |

## Definition of done
1. Acceptance criteria are met.
2. Unit and API tests pass, including negative authorization tests.
3. Logs do not expose passwords, tokens or answer keys.
4. Accessibility and responsive behavior are checked.
5. Migration, documentation and rollback notes exist.
6. A reviewer other than the author approves the change.

## Current prototype boundaries
This ZIP includes integrated operations endpoints for halls, invigilation, schedule conflict checks, exam readiness, dashboards and audit queries. Other roadmap items remain future work or lightweight implementations. Handwriting image snapshots currently reside in MongoDB; use private object storage before a real college pilot. Student enrolment/cohort is not yet a complete first-class model.
