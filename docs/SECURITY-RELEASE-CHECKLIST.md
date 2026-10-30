# Security and Release Checklist

## Local demonstration
- [ ] Use a unique `JWT_SECRET` of at least 32 random characters.
- [ ] Never publish demo passwords or use seeded users in production.
- [ ] Keep `.env` out of Git and shared archives.
- [ ] Use a non-production database for demos.
- [ ] Verify `/api/health` and `/api/ready`.

## Before a college pilot
- [ ] Require TLS and review token/session storage.
- [ ] Configure exact CORS origins.
- [ ] Configure SMTP and verify reset links use the correct public origin.
- [ ] Store papers and answer sheets in private object storage with short-lived signed access.
- [ ] Add a real student-enrolment/cohort model and test row-level access.
- [ ] Define retention/deletion policy for answer sheets, logs and personal data.
- [ ] Run dependency audit and triage high/critical findings.
- [ ] Test expired tokens, role escalation, object-ID substitution and account deactivation.
- [ ] Run concurrency tests for start, autosave and final submission.
- [ ] Rehearse MongoDB backup restore.
- [ ] Review accommodations, accessibility and emergency extension policies.
- [ ] Have the examination controller approve grade and revaluation rules.

## Release gates
- [ ] CI tests pass and frontend production build succeeds.
- [ ] Database migration/seed strategy is documented.
- [ ] Backup exists and rollback is rehearsed.
- [ ] UAT is signed off by each role.
- [ ] Support contact and incident process are available.
