# SR&C development site

The development server connects to PostgreSQL and defaults to `srca_test` on
`localhost:5432` as `postgres`. It listens only on `127.0.0.1`. Install
dependencies with `npm install`. Set these variables in the same PowerShell
window before starting it:

```powershell
$env:PGDATABASE = 'srca_test'
$env:PGPASSFILE = Join-Path $env:APPDATA 'postgresql\pgpass.conf'
$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
npm start
```

Visit `http://localhost:8080`. Set `PGHOST`, `PGPORT`, `PGUSER`, and
`PGDATABASE` if your development connection differs. The password file must
match those values; do not put credentials in the repository. The development
database must have the existing schema, the
[project application migration](migrations/001_project_application_inquiry_fields.sql),
[legacy MFA replay-protection migration](migrations/002_staff_mfa_replay_protection.sql),
[project/business migration](migrations/003_split_projects_and_businesses.sql),
the [site content migration](migrations/004_site_page_content_drafts.sql),
the [site content version migration](migrations/005_site_page_content_versions.sql),
and the [MFA removal migration](migrations/006_remove_mfa.sql).
See [PROJECT-MIGRATION.md](PROJECT-MIGRATION.md) before running migration 003
on another database. A schema reference is available in
[srca_test_schema.sql](srca_test_schema.sql).

Apply migration 004 to every database before starting the updated application,
for example with `psql -d "$env:PGDATABASE" -f migrations/004_site_page_content_drafts.sql`.
It creates the shared page-content table, draft image descriptions, and the
legacy project import index. The schema reference includes these columns and
indexes for fresh local databases.

Apply migration 005 after migration 004 to add the published site-content
version history. The first admin visit to `/admin/site-content` creates an
initial baseline snapshot automatically; publishing and restoring create
additional snapshots in their content transaction. Fresh databases should use
the updated [schema reference](srca_test_schema.sql).

Apply migration 006 to existing databases to remove the unused MFA factor table
and its account flag. The schema reference no longer includes MFA fields.

Visitors may browse the public pages and published database projects without
signing in. Registration and sign-in use a password and a server-managed
session. Submissions require sign-in, and the "Your inquiries" page shows only the
signed-in account's submissions. Submission contact details are a shared
profile: submitting again updates the profile displayed for all submissions.
Existing password hashes in other formats are not supported.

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
are saved together, and the submitter sees the status on the "Your inquiries" page.
Other inquiry edits and deletion are not connected. Project applications, field reports,
businesses, project editing and the public-page editor are connected to the database.

The public-page editor saves changes as private drafts. Admins can preview those
drafts on the page, publish them for every visitor, or discard them to restore
the current published/template content. Its editor controls use explicit
`data-content-key` values in the EJS templates. Text is rendered as text, and
project records remain in the existing project admin workflow.

For persistent image uploads, configure a shared S3-compatible bucket before
using the upload control. Set `SITE_CONTENT_IMAGE_BUCKET`,
`SITE_CONTENT_IMAGE_REGION`, `SITE_CONTENT_IMAGE_ACCESS_KEY`,
`SITE_CONTENT_IMAGE_SECRET_KEY`, and `SITE_CONTENT_IMAGE_PUBLIC_BASE_URL` in
the server environment. Grant the access key `PutObject` access to
`site-content/*`; configure the bucket or CDN to serve those objects publicly
or set the public base URL to a serving CDN. For S3-compatible storage, set
`SITE_CONTENT_IMAGE_ENDPOINT` to its HTTPS endpoint. Do not commit credentials.
Admins can also use approved `/images/` or HTTPS image addresses without
uploading. Uploaded files are sent to the server and persisted to the shared
bucket; the database stores the resulting public URL.

In the database, `fieldProjects`, `tasks`, `records`, and field-related data
are stored in PostgreSQL. Field reports reference field projects by `fieldProjectId`;
applications reference university projects by `universityProjectId`.

Run existing tests with `npm test`. To also run the database write test,
set `PGPASSFILE` and `PGDATABASE` as above, then:

```powershell
$env:RUN_DB_TESTS = '1'
node --test
```

The database test only runs against `srca_test` and removes its own uniquely
named test records. It requires the `Education` pillar and the migration.
