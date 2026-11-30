-- Asking a fingerprint device to send a day's scans again. Some firmware
-- uploads only the scans made after its Cloud Server (ADMS) setting was
-- switched on; the dashboard can then ask for the day, and the device answers
-- at its next contact. One request per device at a time.
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "resend_date" date;
--> statement-breakpoint
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "resend_requested_at" timestamp;
--> statement-breakpoint
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "resend_sent_at" timestamp;
--> statement-breakpoint
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "resend_command_id" integer;
--> statement-breakpoint
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "resend_result" integer;
