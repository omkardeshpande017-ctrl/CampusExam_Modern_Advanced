# Modern CampusExam Architecture (v2.1)

## Core experience
- Role-specific workspaces for Admin, HOD, Teacher and Student.
- Exam scheduling and status control.
- Result records and result publication support.
- Admin-controlled revaluation windows and applications.
- Academic structure: departments, courses and subjects.
- Question-bank CRUD with answer keys excluded from normal list responses.
- Student exam attempts with server-side deadline checks, answer autosave and submission receipts.
- Role-targeted announcements, personal notifications and CSV reporting.
- Security middleware, authentication, rate limiting, audit schema and reusable frontend API clients.

## API routes
- `/api/auth` — login and current user.
- `/api/exams` — exam listing and management.
- `/api/results` — results.
- `/api/revaluation` — revaluation windows and applications.
- `/api/academics` — departments, courses, subjects.
- `/api/question-bank` — question authoring and retrieval.
- `/api/attempts` — start, load questions, autosave answers, submit.
- `/api/notifications` — personal inbox and read state.
- `/api/announcements` — audience-specific announcements.
- `/api/reports` — overview metrics and result CSV export.
- `/api/health` — health status.

## Production-hardening checklist
- Add integration tests against a disposable MongoDB instance.
- Ensure every route checks record ownership and department scope, not only role.
- Use transactions for result publication and audit history.
- Add idempotency for attempt creation and submission.
- Complete file upload scanning and signed object-storage access for handwritten sheets.
- Add scheduled background jobs, durable notification delivery and backup/restore drills.
- Use strong production secrets and disable development demo credentials before deployment.
