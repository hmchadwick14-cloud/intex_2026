<<<<<<< Updated upstream
# SRC&A development site
=======
# SR&CA prototype
>>>>>>> Stashed changes

The development server connects to PostgreSQL and defaults to `srca_test` on
`localhost:5432` as `postgres`. It listens only on `127.0.0.1`. Install
dependencies with `npm install`. Set these variables in the same PowerShell
window before starting it:

<<<<<<< Updated upstream
```powershell
$env:PGDATABASE = 'srca_test'
$env:PGPASSFILE = Join-Path $env:APPDATA 'postgresql\pgpass.conf'
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:SESSION_SECRET = [Convert]::ToBase64String($bytes)
npm start
```
=======
The PostgreSQL connection uses `DB_PASSWORD` from the environment, with
optional `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_NAME`. The connection is not
yet used by the demo workflows. See [database integration gaps](./DATABASE-INTEGRATION.md)
for the remaining work and local admin setup.

Projects, tasks, inquiries, field records and published page edits are stored
in the current browser's local storage. They are not shared across browsers or
devices, and can be lost when browser data is cleared. Do not enter real
personal or sensitive information. The project board treats project-specific
inquiries as applications. Field tasks can be marked ready locally, and
rejected records can be marked for reassignment with feedback, but neither
action sends anything to the separate field app.
>>>>>>> Stashed changes

Visit `http://localhost:3000`. Set `PGHOST`, `PGPORT`, `PGUSER`, and
`PGDATABASE` if your development connection differs. The password file must
match those values; do not put credentials in the repository. The development
database must have the existing schema, the migration described in
[DATABASE-SETUP.md](DATABASE-SETUP.md), and configured pillars.

<<<<<<< Updated upstream
Visitors may browse the public pages and published database projects without
signing in. Registration and sign-in use a password and a server-managed
session. Submissions require sign-in, and the service portal shows only the
signed-in account's submissions. Submission contact details are a shared
profile: submitting again updates the profile displayed for all submissions.
Existing password hashes in other formats are not supported.

**Development only:** Sessions are stored in server memory and disappear on
restart. The server refuses to run with `NODE_ENV=production`. Email
verification, password recovery, MFA, HTTPS configuration and a persistent
session store are not implemented. MFA-enabled staff cannot sign in. Do not
deploy this configuration or use it for real personal information.

The admin workspace requires an active account with `staff_user.staffrole`
equal to `admin`; see [DATABASE-SETUP.md](DATABASE-SETUP.md) for controlled
provisioning. Its inquiry and project-application lists read from PostgreSQL.
Inquiry search, filters, email drafts, and CSV export use the loaded database
inquiries. Admins can update an inquiry's status; the change and its history
are saved together, and the submitter sees the status in the service portal.
Other inquiry edits, deletion, project-application approvals and sending
responses are not connected. Other records tabs, task management, businesses,
project editing and the public-page editor remain browser-local prototypes.
They do not modify database submissions or public projects, send email, or
deploy field tasks. Existing browser-local demo submissions are not migrated.

Run existing tests with `node --test`. To also run the database write test,
set `PGPASSFILE` and `PGDATABASE` as above, then:

```powershell
$env:RUN_DB_TESTS = '1'
node --test
```

The database test only runs against `srca_test` and removes its own uniquely
named test records. It requires the `Education` pillar and the migration.
=======
On the admin Inquiry search page, search inquiries by field and select multiple values
in dropdown-based filter categories. Values within a category match any selected
value; different categories must all match. An inquiry's email response button
opens the default email application with the recipient and "SRC&A Inquiry
Response" as the subject. CSV export downloads matching records from this
browser only. Cells that could be interpreted as spreadsheet formulas are
prefixed with an apostrophe for safety. Each Records tab also exports all
records in that local collection as CSV; nested data is represented as JSON.

The records tabs edit or delete the local users, inquiries, projects, tasks,
field records and businesses. Complex values are edited as JSON. User promotion
changes demo access only; the user must sign in again to see the change.
Use the Businesses page to add a name, description, and optional attached demo
user identified as a partner or field worker. Legacy name-only businesses
remain available. Project responses and approvals are saved locally and open an email draft;
an admin must send it manually. No email is sent automatically.

Staff can add notes and contacts, assign a named demo admin, and track inquiry
status separately from project approval. The service portal shows both inquiry
and application status where applicable, but not staff notes or contacts. Edit a user's first and last name in
the Users tab to make a promoted admin available as an owner. Opening a response
draft marks an inquiry responded even though it may not have been sent; staff
can change that mark in Staff tracking. Unanswered inquiries are flagged on
the fifth weekday after submission (Monday-Friday, excluding the submission
day; holidays are not excluded). Older inquiries without submission dates show
an unknown deadline.

The inquiry form captures its source page and supports multiple pillars for
general inquiries and multiple support types. Selecting a project hides the
pillar selection and shows optional questions about the
applicant's plan, assistance needed and other details. Project inquiries and
their answers appear in collapsible cards on the project board's applications
tab and in inquiry records. General inquiries retain the message field. Admin pages with multiple
sections use tabs. Giving ranges are shown without a currency until one is
specified. The demo field workspace has been removed; existing local field
records remain available for review and editing.

The service portal has collapsible inquiry and application cards. Applicants
can add updates to project applications; admins see them on the Project board's
Project updates tab. Admins can add update requests or milestones, with optional
due dates, for one approved applicant or all approved applicants for a project.
These updates are visible only in this browser and do not send notifications.
>>>>>>> Stashed changes
