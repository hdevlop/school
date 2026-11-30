-- A reward's points now come from its reward type (BEHAVIOR_REWARD_TYPE_POINTS
-- in @sms/contracts), so every teacher's points compare. The bank's templates
-- carried points typed by hand, which the app no longer reads; set them to the
-- scale so the database says what the screens show. Recorded rewards keep the
-- points they were given. Idempotent. Keep in step with the contracts scale.
UPDATE "behavior_reward_templates" SET "points" = CASE "reward_type"
    WHEN 'verbal_praise' THEN 1
    WHEN 'written_praise' THEN 2
    WHEN 'merit' THEN 2
    WHEN 'badge' THEN 3
    WHEN 'privilege' THEN 3
    WHEN 'prize' THEN 4
    WHEN 'certificate' THEN 5
    ELSE 1
  END,
  "updated_at" = now()
WHERE "points" IS DISTINCT FROM CASE "reward_type"
    WHEN 'verbal_praise' THEN 1
    WHEN 'written_praise' THEN 2
    WHEN 'merit' THEN 2
    WHEN 'badge' THEN 3
    WHEN 'privilege' THEN 3
    WHEN 'prize' THEN 4
    WHEN 'certificate' THEN 5
    ELSE 1
  END;
