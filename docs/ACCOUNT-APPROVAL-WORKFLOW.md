# Account creation and Admin approval

## Rules

- Public registration creates a **pending registration request**, not a login-enabled user account.
- Only Admins can approve/reject requests or create accounts directly.
- Public registration cannot request the Admin role. Admins create Admin accounts from **People & roles**.
- The system permits at most two Admin accounts and one HOD account (including inactive accounts). Multiple Teachers and Students are supported.
- Passwords are hashed with bcrypt; registration requests do not expose password hashes through the API. Strong passwords require 10–128 characters with uppercase, lowercase, a number and a symbol.
- Registration submissions are rate-limited. Admin actions are recorded in the audit log.

## Seeded development accounts

Run `npm run seed` from the project root after configuring MongoDB. The seed creates/updates two Admins, one HOD, three Teachers and five Students, along with the sample CSE course, subjects, allocations, exams and sample result.

| Role | Email | Password (development only) |
|---|---|---|
| Admin | `admin@campusexam.demo` | `Campus@123` |
| Admin | `admin2@campusexam.demo` | `Campus@123` |
| HOD | `hod@campusexam.demo` | `Campus@123` |
| Teacher | `teacher@campusexam.demo` | `Campus@123` |
| Teacher | `teacher2@campusexam.demo` | `Campus@123` |
| Teacher | `teacher3@campusexam.demo` | `Campus@123` |
| Student | `student@campusexam.demo` | `Campus@123` |
| Student | `student2@campusexam.demo` | `Campus@123` |
| Student | `student3@campusexam.demo` | `Campus@123` |
| Student | `student4@campusexam.demo` | `Campus@123` |
| Student | `student5@campusexam.demo` | `Campus@123` |

These shared credentials are for local development only. Change all seeded passwords and configure secure secrets before production use.

## Flow

1. A visitor selects **Request a new account**, fills in name/email/role/department/password, and submits.
2. The request remains pending and cannot log in yet.
3. An Admin opens **People & roles**, checks the request, and approves or rejects it.
4. Approval creates the account using the already-hashed password. The role capacity rules are checked again on the server.
5. Admins can also create accounts directly and activate/deactivate existing accounts.
