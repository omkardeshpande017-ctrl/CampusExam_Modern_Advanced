# Password recovery and account security

## User flow

1. On the sign-in screen, choose **Forgot password?**.
2. Enter the account's registered email address.
3. If the account is active and email delivery is configured, the service sends a one-time reset link.
4. The link expires after 15 minutes. Only a SHA-256 digest of the random token is stored in MongoDB.
5. A successful reset consumes the token and increments `tokenVersion`, invalidating previously issued JWT sessions.
6. The new password must be 10–128 characters and contain uppercase, lowercase, numeric and symbol characters. Reusing the current password is rejected.

## Email configuration

Set these server environment variables for a deployed environment:

- `CLIENT_URL`: public URL of the deployed frontend (no trailing slash required).
- `SMTP_HOST`: SMTP server hostname.
- `SMTP_PORT`: commonly `587` for STARTTLS or `465` for implicit TLS.
- `SMTP_SECURE`: `true` for implicit TLS, otherwise `false`.
- `SMTP_USER` and `SMTP_PASSWORD`: SMTP credentials, if the provider requires authentication.
- `SMTP_FROM`: verified sender address.

Do not put SMTP credentials in frontend environment variables or commit them to source control. Without SMTP configuration, the server intentionally does not expose reset links in production responses; local development can return a development-only reset link to simplify testing.

## Security controls

- Generic response for both known and unknown email addresses to reduce account enumeration.
- Rate limits on login, registration, forgot-password and reset-password endpoints.
- Cryptographically random 256-bit reset token; only its SHA-256 digest is stored.
- Fifteen-minute expiry and single-use token consumption.
- Reset tokens are never returned in production API responses.
- Password reset invalidates existing JWTs using `tokenVersion`.
- The client removes the token query parameter from the address bar as soon as the reset screen has captured it.

## Local testing

1. Start MongoDB and configure `server/.env`.
2. Configure `CLIENT_URL=http://localhost:5173`.
3. For local development, SMTP may be omitted; submit an active account's email on **Forgot password?** and open the returned development-only link.
4. Reset the password and verify that the old password no longer works and the new password does.
5. For production, configure SMTP and verify delivery with a real test mailbox before release.
