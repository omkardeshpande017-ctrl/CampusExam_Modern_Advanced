# Operations API

Except `/api/health` and `/api/ready`, endpoints require a bearer token.

| Method | Endpoint | Roles | Purpose |
|---|---|---|---|
| GET | `/api/operations/dashboard` | authenticated roles | Role-aware metric summary |
| GET | `/api/operations/halls` | authenticated | List halls |
| POST | `/api/operations/halls` | Admin | Create a hall with capacity/facilities |
| PATCH | `/api/operations/halls/:id` | Admin | Update hall metadata or active status |
| GET | `/api/operations/schedule/conflicts` | Admin, HOD | Check cohort, room and invigilator time overlaps |
| GET | `/api/operations/invigilation` | Admin, HOD, Teacher | View assignments; teachers see their own |
| POST | `/api/operations/invigilation` | Admin, HOD | Assign a faculty member and hall with overlap checks |
| PATCH | `/api/operations/invigilation/:id/release` | Admin, HOD | Release an assignment |
| GET | `/api/operations/exam-readiness/:examId` | Admin, HOD, Teacher | Readiness checklist |
| GET | `/api/operations/audit` | Admin, HOD | Paginated audit search |
| GET | `/api/ready` | public | Database readiness probe |

Conflict check example:
`GET /api/operations/schedule/conflicts?startsAt=2026-11-10T09:00:00Z&durationMinutes=120&course=<courseId>&semester=5&section=A&hallId=<hallId>&invigilatorIds=<userId1>,<userId2>`

The assignment endpoint rechecks hall and invigilator overlaps when writing. Cohort checks depend on course/semester/section being populated on existing exams.
