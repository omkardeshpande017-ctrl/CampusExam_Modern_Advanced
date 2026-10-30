# Smart Exam — Build Verification Report

Verification performed in the available environment on 2026-10-15.

## Passed
- Backend JavaScript syntax check: 46 source files, 0 syntax errors.
- Backend unit tests: 20 passed, 0 failed.
- Frontend parser check: 91 JS/JSX/TS/TSX source files, 0 parse errors.
- Frontend relative import check: 146 imports checked, 0 unresolved relative imports.
- Account policy tests cover strong passwords, a maximum of two Admin accounts, one HOD account, and unrestricted multiple Teacher/Student roles.
- Password recovery utility tests cover cryptographically random tokens, SHA-256 token digests, 15-minute expiry, and expired/invalid date handling.
- API helper defaults now use the Vite `/api` proxy and the same `ce_token` key as the main application; this fixes inconsistent backend ports and missing Authorization headers in feature API helpers.
- Latest dependency installation attempt timed out in this environment; the actual Vite build remains unverified.
- ZIP integrity is checked after packaging.

## Blocked: full frontend production build

The actual Vite production build could not be executed in this environment because frontend dependencies are not installed and outbound access to the npm registry is unavailable. The earlier npm registry request returned `EAI_AGAIN` for `registry.npmjs.org`. Static parsing and import checks are useful checks but are **not a substitute** for a successful Vite production build. No claim is made that the frontend bundle has been successfully generated here.

## Verify the production build when npm registry access is available

Run from the project root:

```bash
npm run install:all
npm run build
npm test
```

The GitHub Actions workflow contains a frontend dependency-install and production-build job. It retries transient npm registry failures before failing clearly. A successful network-enabled workflow run is needed to confirm the actual Vite build.

Do not describe the project as production-ready until the production build, integration tests, security review, and examination workflow acceptance tests pass.

## Password recovery and API consistency improvements

- The Forgot Password and Reset Password screens connect to the rate-limited API endpoints.
- Reset tokens are random, hashed before storage, expire after 15 minutes, are single-use, and invalidate existing sessions after reset.
- The reset token is removed from the browser address bar after being captured by the reset screen.
- SMTP configuration and local testing instructions are documented in `docs/PASSWORD-RECOVERY.md`.
- Frontend helper modules use the Vite API proxy by default and read the app’s `ce_token` key.

## Account approval workflow added in this revision

- Public registration stores a pending request; it does not create a login-enabled account.
- Only Admins can approve/reject requests or create accounts directly.
- Public registration cannot request the Admin role; Admin accounts are created by an existing Admin.
- The system permits at most two Admin accounts and one HOD account, including inactive accounts. A database unique index protects the single HOD slot.
- Seed now creates 2 Admins, 1 HOD, 3 Teachers and 5 Students.
- The Admin **People & roles** page manages accounts and pending registration requests.
- Registration is rate-limited, passwords are hashed with bcrypt, and Admin actions are audited.
