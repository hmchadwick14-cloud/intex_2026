# Google Authenticator setup

Admin accounts must set up an authenticator after their password is verified.
Google Authenticator is compatible; no Google Cloud project, API key, or Google
account integration is required. Regular accounts continue to use a password.
Staff accounts with MFA already enabled must also complete MFA at sign-in.

## Local development

1. Install Google Authenticator on each admin's phone and enable automatic time
   on the phone and computer.
2. The replay-protection migration has already been applied to the local
   `srca_test` database. For another development database with the existing
   `staff_mfa_factor` table, review and apply
   `migrations/002_staff_mfa_replay_protection.sql` before running the new code.
3. Generate one 32-byte encryption key in a private PowerShell window:

   ```powershell
   $key = New-Object byte[] 32
   [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($key)
   [Convert]::ToBase64String($key)
   ```

   Save the resulting value in a secure password manager or secret manager.
   Do not commit it, share it, or put it in a ticket. Keep a secure backup:
   losing or changing the key makes existing authenticator secrets unreadable.
   Use a separate key for each environment.
4. Before each server start, set `MFA_ENCRYPTION_KEY` to that same saved value,
   along with the PostgreSQL settings and `SESSION_SECRET` in the README:

   ```powershell
   $env:MFA_ENCRYPTION_KEY = Read-Host 'Enter your saved MFA encryption key'
   npm start
   ```

5. A new or promoted admin signs in with their password, scans the QR code in
   Google Authenticator (or enters the setup key), and enters the current
   six-digit code. Save the displayed recovery codes securely; each works once.
   Subsequent sign-ins require a fresh app code or an unused recovery code.
   The setup code cannot be reused for sign-in; wait for the next code.

Enrollment begins after password verification, so anyone who already knows an
unenrolled admin's password could enroll their own device. Provision admins
through a trusted channel, use a unique temporary password, and have the
intended admin enroll immediately. Do not treat first enrollment as proof of
identity.

## Account recovery

Use an unused recovery code when the authenticator is unavailable. If all codes
are lost, a trusted database operator must verify the admin's identity through
an independent channel, securely reset their password, then reset MFA for that
specific staff account in a transaction: set `staff_user.mfa_enabled` to false
and delete its `staff_mfa_factor` row. Confirm the account ID before making
changes, record the action without recording secrets, and have the admin enroll
immediately. Deleting the factor invalidates existing MFA-verified sessions.
There is no self-service recovery or recovery-code regeneration UI yet.

## Before production

This application is still development-only and refuses production mode. Before
using real accounts or data:

- Configure HTTPS, secure cookies, a durable session store, and shared,
  durable account/IP rate limiting; current sessions and MFA attempt limits are
  in memory and reset on restart.
- Use a managed secrets service for the encryption key, restrict access, back it
  up, and plan a secure key-rotation/re-encryption process. Key rotation is not
  automated.
- Establish verified admin provisioning, password recovery, MFA reset and
  auditing procedures. Protect first-time enrollment and plan for lost phones.
- Obtain a security review and test the deployment and database migration. TOTP
  is not phishing-resistant; consider passkeys/security keys for higher assurance.
