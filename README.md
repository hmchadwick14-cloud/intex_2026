# SRCA prototype

Run `npm start` and visit `http://localhost:3000`. Staff access is a demo
selection on the login page, not authentication or authorization. Admin
navigation and public-page editing appear after selecting the admin demo.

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

On the admin inquiry records page, choose a field to search and optionally
filter by inquiry type. CSV export downloads the matching records from this
browser only. Cells that could be interpreted as spreadsheet formulas are
prefixed with an apostrophe for safety.