-- Applies the database schema change for staff mfa replay protection.

ALTER TABLE staff_mfa_factor ADD COLUMN IF NOT EXISTS last_totp_step bigint;
