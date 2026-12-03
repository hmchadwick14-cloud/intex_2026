# SR&C website

Node.js and PostgreSQL website for Solomon Rise & Care Association.

## Local development

Requirements: Node.js 20.19 or later and PostgreSQL. Install packages with
`npm install`, then run the PowerShell helper from the repository folder:

```powershell
.\start-dev.ps1
```

The helper defaults to PostgreSQL at `localhost:5432`, user `postgres`, and
database `srca_test`. It uses `%APPDATA%\postgresql\pgpass.conf` for the
database password and creates a development session secret. The server listens
on `127.0.0.1` and defaults to port 8080. Visit `http://localhost:8080`.

To start the server manually, configure `PGHOST`, `PGPORT`, `PGUSER`,
`PGDATABASE`, and either `PGPASSWORD` or `PGPASSFILE`. Set `SESSION_SECRET` to
at least 32 characters, then run `npm start`.

## Database setup

For a new, empty PostgreSQL database, apply the single bootstrap migration:

```powershell
psql -h localhost -p 5432 -U postgres -d srca_test -f .\migrations\001_fresh_install.sql
```

If `psql` is unavailable in PowerShell, open pgAdmin's Query Tool for the
target database, open `migrations/001_fresh_install.sql`, and execute it there.
The migration creates the current schema and the three required pillars. It
does not copy users, projects, inquiries, field reports, or other records from
the development database.

**Run this migration only on an empty database.** Do not run it on the existing
`srca_test` database or another database that already has the schema; it creates
tables and constraints rather than upgrading existing data. `srca_test_schema.sql`
is a schema reference, not a separate migration. Back up any database before
changing its schema.

## Application behavior

- Public project listings, inquiries, accounts, field projects, report
  assignments, field submissions, and site-content drafts use PostgreSQL.
- Submitted field reports appear in the admin workspace after they synchronize
  from the neighboring Field App.
- The Users admin list reads accounts and staff roles from PostgreSQL. The
  legacy Business Management page and older browser-only demo records use that
  browser's local storage; they are not shared database records.
- A user's submissions share one contact profile. Submitting again updates the
  profile displayed with their submissions.
- Site-content edits are saved as private drafts. Admins can publish or discard
  drafts, and published-content history is stored in PostgreSQL.
- Site image uploads require shared S3-compatible storage configured with
  `SITE_CONTENT_IMAGE_BUCKET`, `SITE_CONTENT_IMAGE_REGION`,
  `SITE_CONTENT_IMAGE_ACCESS_KEY`, `SITE_CONTENT_IMAGE_SECRET_KEY`, and
  `SITE_CONTENT_IMAGE_PUBLIC_BASE_URL`. `SITE_CONTENT_IMAGE_ENDPOINT` is
  optional. Do not commit storage credentials.
- The first admin is provisioned through `services/adminProvisioning.js`; the
  repository does not currently include a command-line wrapper for it.

## Production security notes

When `NODE_ENV=production`, sessions are stored in PostgreSQL and database TLS
is enabled using `certs/us-east-1-bundle.pem`. Set `SESSION_SECRET`, PostgreSQL
connection variables, and `NODE_ENV=production` in the hosting environment.
Set `MFA_ENCRYPTION_KEY` to a base64-encoded 32-byte key if staff MFA factors
are enabled. The hosting environment supplies `PORT`.

This is not yet hardened for real personal information: session cookies are not
configured with the `Secure` flag behind an HTTPS proxy, rate limits are kept
in process memory, and email verification and password recovery are not
implemented. Complete those items before using the site for public production
accounts. See [AWS_DEPLOYMENT.md](AWS_DEPLOYMENT.md) for Elastic Beanstalk
configuration notes and the source-bundle file list.

## Tests

Run the regular test suite with `npm test`. To run the database integration
test, configure `PGPASSFILE` and `PGDATABASE=srca_test`, then:

```powershell
$env:RUN_DB_TESTS = '1'
node --test
```

The database test writes and removes uniquely named test records and requires
the `Education` pillar.
