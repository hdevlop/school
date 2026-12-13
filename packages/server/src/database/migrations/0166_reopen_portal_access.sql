-- The parent, teacher and student portal switches are enforced from this
-- release. Until now they were saved but had no effect, so a school may have
-- turned one off without anyone being kept out. Enforcing that stored value
-- would lock a whole role out on deploy. Every switch is set back on, which is
-- what has been happening all along; an administrator closes a portal
-- deliberately from the settings screen once it works.
UPDATE "settings"
SET "parent_access_enabled" = true,
    "teacher_access_enabled" = true,
    "student_access_enabled" = true,
    "updated_at" = now()
WHERE "parent_access_enabled" IS DISTINCT FROM true
   OR "teacher_access_enabled" IS DISTINCT FROM true
   OR "student_access_enabled" IS DISTINCT FROM true;
