# API Route Map

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public health check |
| POST | `/api/auth/login` | Public, rate limited |
| GET | `/api/auth/me` | Authenticated |
| GET/POST | `/api/exams` | Authenticated / Admin or Teacher create |
| PATCH | `/api/exams/:id/status` | Admin |
| GET/POST | `/api/results` | Authenticated / Admin or Teacher create |
| GET | `/api/revaluation/windows` | Authenticated |
| POST | `/api/revaluation/windows` | Admin |
| GET/POST | `/api/academics/departments` | Authenticated / Admin create |
| GET/POST | `/api/academics/courses` | Authenticated / Admin create |
| GET/POST | `/api/academics/subjects` | Authenticated / Admin create |
| GET/POST | `/api/question-bank/exam/:examId` | Authenticated / Admin or Teacher create |
| POST | `/api/attempts/exam/:examId/start` | Student |
| GET | `/api/attempts/:id/questions` | Student owner |
| PUT | `/api/attempts/:id/answers` | Student owner |
| POST | `/api/attempts/:id/submit` | Student owner |
| GET | `/api/notifications` | Current user |
| PATCH | `/api/notifications/:id/read` | Current user |
| GET/POST | `/api/announcements` | Role-targeted / Admin create |
| GET | `/api/reports/overview` | Admin, HOD, Teacher |
| GET | `/api/reports/results.csv` | Admin, HOD |
