# API reference (starter)

All routes are prefixed with `/api`. Protected routes require `Authorization: Bearer <token>`.

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | API health |
| POST | `/auth/login` | Public | Get JWT |
| GET | `/auth/me` | Signed in | Current profile |
| GET | `/exams` | Signed in | List exams visible to role |
| POST | `/exams` | Admin, Teacher | Create exam |
| PATCH | `/exams/:id/status` | Admin | Change status |
| GET | `/results` | Signed in | List visible results |
| POST | `/results` | Admin, Teacher | Create draft result |
| GET | `/revaluation/windows` | Signed in | List windows (students see open only) |
| POST | `/revaluation/windows` | Admin | Create window |
| PATCH | `/revaluation/windows/:id/status` | Admin | Open/pause/close window |
| GET | `/revaluation/applications` | Signed in | List applications (student-scoped) |
| POST | `/revaluation/applications` | Student | Apply for published exam subject |
| PATCH | `/revaluation/applications/:id/decision` | Admin | Record workflow decision |

This is an MVP API, not the complete endpoint list in the original blueprint. Add pagination, stronger audit events, and tests before production.

## Authentication and account security
- `POST /api/auth/login` — email/password sign-in; returns a short-lived bearer token.
- `POST /api/auth/forgot-password` — accepts `{ "email": "..." }`; always returns a generic response to prevent account enumeration. In development without SMTP, returns `developmentResetUrl` for local testing only.
- `POST /api/auth/reset-password` — accepts `{ "token": "...", "password": "..." }`; token is single-use, stored hashed and expires after 15 minutes.
- `POST /api/auth/change-password` — authenticated; accepts `{ "currentPassword": "...", "newPassword": "..." }`. Changing a password invalidates existing bearer sessions.
- `GET /api/auth/me` — returns the current authenticated user.
