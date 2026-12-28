-- ══ 🧍 האווטאר של המתאמן ══
-- רשימת בחירות קצרה (גוון עור, שיער, זקן, משקפיים, צורת פנים, מבנה גוף),
-- בלי שום תמונה. המתאמן שומר אותה בעצמו, והמאמן קורא אותה עם שאר השורה.
-- תוספת בלבד: האתר שבאוויר לא משתמש בעמודה, והאפליקציה מסתירה את האווטאר
-- עד שהיא קיימת.

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS avatar jsonb;

-- המתאמן כותב לכאן ישירות, ולכן רק אובייקט קטן
ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_avatar_small;
ALTER TABLE public.clients ADD CONSTRAINT clients_avatar_small
  CHECK (avatar IS NULL OR (jsonb_typeof(avatar) = 'object' AND length(avatar::text) <= 400));

-- השער של עדכון עצמי (2026-10-04_client_self_guard.sql): אותה פונקציה בדיוק,
-- עם 'avatar' ברשימת השדות שהמתאמן משנה בעצמו.
CREATE OR REPLACE FUNCTION public.guard_client_self_update()
RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  caller  text := auth.jwt() ->> 'email';
  allowed text[] := ARRAY[
    -- פרופיל (dashboard: saveProfile)
    'name', 'phone', 'age', 'height', 'gender', 'current_weight', 'body_fat', 'goal',
    'activity_level', 'enhancement_status',
    -- יעדים (פרופיל, ועורך התפריט העצמי של העצמאי)
    'target_calories', 'target_protein', 'target_carbs', 'target_fat', 'target_water',
    -- פציעות, מעקב מחזור, נוכחות
    'injuries', 'period_active', 'period_updated_at', 'last_seen',
    -- האווטאר (dashboard: saveAvatar)
    'avatar'
  ];
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
  unfreezing boolean := (OLD.frozen_until IS NOT NULL AND NEW.frozen_until IS NULL);
  k text;
BEGIN
  IF current_user <> 'authenticated' OR caller IS NULL OR caller <> OLD.email
     OR caller = COALESCE(OLD.coach_email, '') OR caller = 'halel1201@gmail.com' THEN
    RETURN NEW;
  END IF;

  FOR k IN SELECT jsonb_object_keys(n) LOOP
    CONTINUE WHEN (n -> k) IS NOT DISTINCT FROM (o -> k);
    CONTINUE WHEN k = ANY (allowed);
    -- קוד הפניה: נוצר פעם אחת, כשאין עדיין
    CONTINUE WHEN k = 'referral_code' AND (o ->> k) IS NULL;
    -- הפשרה עצמית: מבטלים הקפאה, חוסמים הקפאה חוזרת, ומקצרים את הסיום
    -- בימים שלא נוצלו. הארכה — לא.
    CONTINUE WHEN k = 'frozen_until' AND unfreezing;
    CONTINUE WHEN k = 'freeze_blocked_until' AND unfreezing;
    CONTINUE WHEN k = 'coaching_end' AND unfreezing
      AND NEW.coaching_end IS NOT NULL AND OLD.coaching_end IS NOT NULL
      AND NEW.coaching_end <= OLD.coaching_end;
    RAISE EXCEPTION 'אין הרשאה לשנות את השדה %', k USING ERRCODE = '42501';
  END LOOP;
  RETURN NEW;
END
$fn$;
