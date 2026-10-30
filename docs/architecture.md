# Architecture

- **Client:** React 18 + Vite; role-aware navigation and dashboard components.
- **API:** Express 4 REST API with Helmet, CORS, login rate limiting, JWT authentication, and role middleware.
- **Database:** MongoDB via Mongoose. Models currently include users, exams, results, revaluation windows/applications, and audit log schema.
- **Authorization:** Server checks role for protected write operations; student result/application queries are scoped to the authenticated student.

## Important extension points
1. Add schemas and CRUD routes for departments, courses, subjects, questions, attempts, answers, evaluations, notifications, and system settings.
2. Record every privileged mark/result/revaluation change in `AuditLog` and use transactions where supported.
3. Add test suites for permissions, date windows, exam attempts, duplicate submissions, grading bounds, and revised-result history.
4. Add secure object storage and signed access for handwriting images/strokes. Do not place large binary payloads directly in ordinary documents.
5. Add CSRF/session strategy as appropriate, stronger secret management, logging/monitoring, backups, accessibility testing, and deployment review before production.
