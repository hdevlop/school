-- Staff excluded from attendance (the director, staff who never come to the
-- gate...): off the staff register, never marked absent by the end-of-day
-- close, and their fingerprint scans mark nothing. Everyone starts tracked.
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "attendance_exempt" boolean DEFAULT false NOT NULL;
