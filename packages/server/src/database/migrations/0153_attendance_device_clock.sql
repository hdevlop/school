-- How far ahead of the school clock a device stamps its scans, from the
-- scans it sends as they are made (0 when its clock looks right). Scans
-- dated in the future are no longer turned into marks.
ALTER TABLE "attendance_devices" ADD COLUMN IF NOT EXISTS "clock_ahead_minutes" integer;
--> statement-breakpoint
-- An F18 whose clock ran hours ahead made marks for days that had not
-- come yet (an arrival "at 00:05" tomorrow). They are no attendance.
DELETE FROM "attendance" WHERE "type" = 'staff' AND "source" = 'device' AND "date" > CURRENT_DATE;
--> statement-breakpoint
DELETE FROM "attendance_device_punches" WHERE "punched_at"::date > CURRENT_DATE;
