-- Applies the database schema change for project application inquiry fields.

-- Migration steps apply together so the schema cannot be left partially updated.
BEGIN;

ALTER TABLE project_application
  ADD COLUMN inquirytype varchar(255),
  ADD COLUMN givingrange varchar(255),
  ADD CONSTRAINT project_application_inquirytype_check
    CHECK (inquirytype IN ('donor', 'funder', 'university', 'business', 'volunteer/mentor', 'other'));

COMMIT;
