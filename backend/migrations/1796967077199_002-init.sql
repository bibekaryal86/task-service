-- Up Migration
ALTER TABLE members ADD COLUMN notification_email CITEXT;

-- Down Migration
ALTER TABLE members DROP COLUMN notification_email;