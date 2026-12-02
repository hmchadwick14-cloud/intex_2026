# SR&CA development site

The development server connects to PostgreSQL and defaults to `srca_test` on
`localhost:5432` as `postgres`. It listens only on `127.0.0.1`. Install
dependencies with `npm install`. Set these variables in the same PowerShell
window before starting it:

```powershell
$env:PGDATABASE = 'srca_test'
$env:PGPASSFILE = Join-Path $env:APPDATA 'postgresql\pgpass.conf'
$env:MFA_ENCRYPTION_KEY = Read-Host 'Enter your saved MFA encryption key'
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
npm start
```

Visit `http://localhost:8080`. Set `PGHOST`, `PGPORT`, `PGUSER`, and
`PGDATABASE` if your development connection differs. The password file must
match those values; do not put credentials in the repository. The development
database must have the existing schema, the
[project application migration](migrations/001_project_application_inquiry_fields.sql),
[staff MFA migration](migrations/002_staff_mfa_replay_protection.sql),
[project/business migration](migrations/003_split_projects_and_businesses.sql),
and configured pillars. See [PROJECT-MIGRATION.md](PROJECT-MIGRATION.md) before
running migration 003 on another database. A schema reference is available in
[srca_test_schema.sql](srca_test_schema.sql).

Visitors may browse the public pages and published database projects without
signing in. Registration and sign-in use a password and a server-managed
session. Submissions require sign-in, and the service portal shows only the
signed-in account's submissions. Submission contact details are a shared
profile: submitting again updates the profile displayed for all submissions.
Existing password hashes in other formats are not supported.

Admins must enroll an authenticator and verify a code after entering their
password. Follow [MFA-SETUP.md](MFA-SETUP.md) to create and protect the required
encryption key, enroll accounts, and prepare for deployment.

**Development only:** Sessions and rate limits are stored in server memory and
disappear on restart. The server refuses to run with `NODE_ENV=production`.
Email verification, password recovery, HTTPS configuration and a persistent
session store are not implemented. Do not deploy this configuration or use it
for real personal information.

The admin workspace requires an active account with `staff_user.staffrole`
equal to `admin`. To create a new admin account, configure the same PostgreSQL
environment variables and run `node scripts/create-admin.js` in an interactive
terminal. It refuses to modify an existing account. Its inquiry and
project-application lists read from PostgreSQL.
Inquiry search, filters, email drafts, and CSV export use the loaded database
inquiries. Admins can update an inquiry's status; the change and its history
are saved together, and the submitter sees the status in the service portal.
Other inquiry edits, deletion, project-application approvals and sending
responses are not connected. Other records tabs, field report management, businesses,
project editing and the public-page editor remain browser-local prototypes.
They do not modify database submissions or public projects, send email, or
deploy field reports. The migration described below handles legacy project-linked
browser-local records; other browser-local demo submissions are not migrated.

In the browser-local prototype, `fieldProjects`, `universityProjects`, `tasks`,
`records`, `applications`, and `inquiries` are separate local-storage collections.
Field tasks and records reference field projects by `fieldProjectId`; local
university applications reference university projects by `universityProjectId`.
The public database Project Board and its applications remain separate from
these browser-local prototype collections. A one-time browser migration retains
legacy `projects` as university projects and creates field-project links for old
tasks and records.

Run existing tests with `npm test`. To also run the database write test,
set `PGPASSFILE` and `PGDATABASE` as above, then:

```powershell
$env:RUN_DB_TESTS = '1'
node --test
```

The database test only runs against `srca_test` and removes its own uniquely
named test records. It requires the `Education` pillar and the migration.
