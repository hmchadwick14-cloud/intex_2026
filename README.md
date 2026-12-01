# SRCA prototype

Run `npm start` and visit `http://localhost:3000`. Access is a demo selection
on the login page, not authentication or authorization. A demo user signs in
with an unverified email address; the service portal matches inquiries by that
email in this browser. Anyone with browser access can impersonate a demo user
or admin. Do not enter real personal or sensitive information.

Projects, tasks, inquiries, field records and published page edits are stored
in the current browser's local storage. They are not shared across browsers or
devices, and can be lost when browser data is cleared. Do not enter real
personal or sensitive information. The project board treats project-specific
inquiries as applications. Field tasks can be marked ready locally, and
rejected records can be marked for reassignment with feedback, but neither
action sends anything to the separate field app.

On a public page, admins can preview changes to static text and image URLs,
then publish the preview locally. Select and preview each changed item before
publishing; discard reloads the published version. Project cards are edited
through the admin project board. The preview and publication are browser-local,
not a deployment to a shared public website. Real authentication, shared
storage and field-app integration remain future work.

On the admin records page, search inquiries by field and select multiple values
in dropdown-based filter categories. Values within a category match any selected
value; different categories must all match. An inquiry's email response button
opens the default email application with the recipient and "SRC&A Inquiry
Response" as the subject. CSV export downloads matching records from this
browser only. Cells that could be interpreted as spreadsheet formulas are
prefixed with an apostrophe for safety.

The records tabs edit or delete the local users, inquiries, projects, tasks,
field records and businesses. Complex values are edited as JSON. User promotion
changes demo access only; the user must sign in again to see the change.
Project responses and approvals are saved locally and open an email draft;
an admin must send it manually. No email is sent automatically.

The inquiry form captures its source page and supports multiple pillars for
general inquiries and multiple support types. Selecting a project hides the
pillar selection and shows optional questions about the
applicant's plan, assistance needed and other details. Project inquiries and
their answers appear in collapsible cards on the project board's applications
tab and in inquiry records. General inquiries retain the message field. Admin pages with multiple
sections use tabs. Giving ranges are shown without a currency until one is
specified. The demo field workspace has been removed; existing local field
records remain available for review and editing.