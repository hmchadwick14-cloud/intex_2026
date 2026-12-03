

ALTER TABLE IF EXISTS staff_mfa_factor ADD COLUMN IF NOT EXISTS last_totp_step bigint;
