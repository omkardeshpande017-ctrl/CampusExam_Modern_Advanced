# CampusExam — Modern Advanced Examination Management System

CampusExam is a full-stack college examination platform built with React, Vite, Node.js, Express and MongoDB. It brings examination operations into one place for Admin, HOD, Teacher and Student roles.

## Highlights
- Four role-based workspaces and a responsive modern interface.
- Admin-approved self-registration, Admin-only account creation, a People & roles console, and server-enforced limits of two Admin accounts and one HOD account.
- Exam scheduling, status management and question-bank APIs.
- Password reset flow, expiring one-time reset tokens, SMTP email delivery support, and session invalidation after password changes.
- Online attempts with server-controlled deadlines, autosaving and submission receipts.
- Results and revaluation workflows.
- Department/course/subject management.
- Notifications, role-targeted announcements, audit schema and reporting.
- CSV result export, reusable UI components, API clients and backend utility tests.

## Requirements
- Node.js LTS and npm
- MongoDB running locally or a MongoDB connection string

## Setup
1. Extract the ZIP and open `CampusExam_Modern_Advanced` in VS Code.
2. Copy `server/.env.example` to `server/.env`.
3. Set a strong `JWT_SECRET`, `MONGODB_URI`, `PORT=5001`, and `CLIENT_URL=http://localhost:5173`. The Vite dev proxy forwards `/api` requests to port 5001.
4. From the project root run `npm run install:all`.
5. Run `npm run seed` to create demo users and sample data.
6. Run `npm run dev`.
7. Open `http://localhost:5173`.

## Local development seed accounts
The seed script creates two Admins, one HOD, three Teachers and five Students for local-only testing. The first accounts are:
- Admin: `admin@campusexam.demo`
- Second Admin: `admin2@campusexam.demo`
- HOD: `hod@campusexam.demo`
- Teacher: `teacher@campusexam.demo`
- Student: `student@campusexam.demo`
- Initial development password: `Campus@123`

These credentials are intentionally **not displayed on the sign-in page**. They are for local development only; rotate them immediately and never use them in a deployed college environment.

## Authentication and account recovery
- The sign-in screen does not prefill or display demo usernames/passwords.
- Password recovery uses single-use, hashed tokens that expire after 15 minutes. Authenticated users can also change their password from Settings.
- The API uses generic responses for password-reset requests to avoid revealing whether an email exists, and rate-limits login and recovery endpoints.
- For local development without SMTP, the API returns a development-only reset link; it is not returned when `NODE_ENV=production`.
- To send reset emails, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `server/.env`.
- Seeded accounts are for local development only. Configure institution-issued accounts and rotate seeded credentials before deployment.

See `docs/ACCOUNT-APPROVAL-WORKFLOW.md` for the registration approval process, role limits and complete seeded account list.

## Validation
- `npm run test:server` runs deterministic backend utility tests.
- `npm run build` creates the frontend production build.
- `GET /api/health` verifies that the backend is responding.

## Important boundaries
This is a substantially expanded development project, not a certified production exam system. Some advanced screens remain UI scaffolds. Handwriting persistence, complete descriptive evaluation, transactional result versioning, exhaustive resource-ownership checks, integration testing, deployment hardening and backup recovery should be completed before using real student records or live examinations. Review `docs/modern-architecture.md` and `docs/feature-matrix.md`.


## Version 3.0 — Operations and delivery hardening

This edition adds an integrated operations API for examination halls, invigilation assignment, room/staff conflict checks, exam-readiness checks, role-aware dashboard metrics, and paginated audit queries. Exam lifecycle transitions are constrained, scheduled online attempts use the scheduled end time, and tablet-sheet submission also finalizes the attempt receipt. Result creation derives a grade through a centralized utility.

### New documentation
- `docs/182-DAY-DELIVERY-ROADMAP.md` — 26-week plan, gates, UAT and pilot.
- `docs/ARCHITECTURE.md` — bounded contexts, trust boundaries and invariants.
- `docs/SECURITY-RELEASE-CHECKLIST.md` — pilot/production release gates.
- `docs/API-OPERATIONS.md` — operations endpoints.
- `docs/LOCAL-SETUP.md` — local and Docker setup.

### Run tests
From the root: `npm test`

### Docker
Set `JWT_SECRET` in the root `.env`, then run `docker compose up --build` and visit `http://localhost:8080`.

### Scope honesty
A 182-day schedule should represent discovery, implementation, verification and rollout—not a file-count target. This ZIP is a more substantial engineering prototype with a delivery plan; it is not a claim that every roadmap item is implemented or ready for a real high-stakes examination. Before pilot, replace in-database handwritten image payloads with private object storage, add first-class student enrolment/cohort data, complete role-scoped UAT, and perform security/load testing.


## Version 3.0 — Engineering operations

Added examination hall inventory, invigilation assignment with room/staff overlap prevention, schedule conflict checks, an exam-readiness checklist, role-aware dashboard metrics, paginated audit queries, readiness health endpoint, constrained exam lifecycle transitions, centralized grade calculation, and a tablet submission fix so a saved answer sheet finalizes its attempt exactly once. The new `Exam operations` workspace is available to Admin, HOD and Teacher roles where appropriate.

New docs are under `docs/`, including the 182-day/26-week roadmap, architecture, operations API, security release checklist and local setup. Docker Compose and GitHub Actions CI scaffolding are included.

**Important scope note:** This is a stronger engineering prototype, not a production-certified high-stakes examination system. The roadmap contains future work; it is not a claim that all items are implemented. Before a real college pilot, replace MongoDB data-URL answer-sheet storage with private object storage, add first-class student cohort/enrolment data, enforce department-scoped audit access, and complete end-to-end, security, accessibility and load testing.

## Workspace usability update
- Added a clearly labelled **Sign out** action in the sidebar and account menu, with a confirmation step to avoid accidental sign-outs.
- Added a profile view with the current account's name, email, role and department where available.
- Added a functional quick search for permitted workspace pages and matching examination titles/subjects.
- Added a help and guidance page with shortcuts to examinations, account security and results.
- Improved the account dropdown and responsive layouts for smaller screens.
