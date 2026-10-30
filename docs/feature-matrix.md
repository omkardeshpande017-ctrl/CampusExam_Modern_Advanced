# Feature Matrix

| Area | Current starter | Remaining production work |
|---|---|---|
| Authentication | JWT login, protected APIs, role middleware, login rate limit | Refresh rotation, password reset, MFA option, exhaustive abuse controls |
| Dashboards | Responsive role-based dashboard UI | Wire every screen to live records and enforce scoped server data |
| Academics | Department/course/subject schemas and APIs | Bulk import, enrollments, semester progression and full edit flows |
| Exams | Exam creation/listing/status control | Complete question paper workflow, accommodations and concurrency tests |
| Question bank | CRUD endpoints, MCQ/descriptive types, rubrics, answer-key field excluded by default | Strong ownership checks, input schemas and objective marking engine |
| Online attempts | Start, question retrieval, answer autosave, deadline and submit receipt | Idempotency, interruption recovery, grading, attempts policy and integration tests |
| Handwriting | Answer-sheet metadata and UI workspace scaffolds | Persist tablet strokes/pages, secure object storage, scanning and viewer integration |
| Evaluation | Evaluation schema and rubric scaffolds | Assignment, moderation, finalization and audit transaction |
| Results | Result models, listing and CSV report | Configurable grades, publication workflow and immutable result versions |
| Revaluation | Windows, application listing and application creation | Fully validate eligibility/window association, reviewer workflow and approved mark revision |
| Notifications | Personal notification inbox and read status | Queue, email/SMS providers, retries and delivery receipts |
| Audit | Audit schema and service | Integrate into all sensitive write operations and protect log retention |
| Reports | Overview and CSV export | Department scoping, export jobs and large data streaming |


## Engineering workflows added
| Workflow | Implemented scope |
|---|---|
| Faculty subject allocation | Admin-only create/deactivate; validates teacher role, course, subject and semester; academic-year and section scoping |
| Teacher paper submission | Assigned-subject enforcement; paper text or hosted attachment URL; type, duration, marks and instructions |
| Paper approval | Admin/HOD review states and reviewer notes |
| Tablet exam | Question-paper/answer-sheet tabs; stylus/finger canvas; page navigation, undo, clear, save and submit |
| Answer sheet API | Authenticated attempt ownership, time-window checks and page-image size limits |
