-- A photo of each bus, shown on its card and its follow-up page. Empty until
-- someone uploads one; the dashboard then draws a bus icon instead.
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "image" text;
