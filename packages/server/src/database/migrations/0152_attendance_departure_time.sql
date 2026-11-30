-- When a staff member left: the last fingerprint scan of their day (at
-- least half an hour after the first), or the time typed in the register.
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "departure_time" text;
