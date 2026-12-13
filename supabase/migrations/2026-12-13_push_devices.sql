-- 2026-12-13_push_devices.sql
-- פוש לכל המכשירים של כל חשבון (לא רק למכשיר האחרון שנפתח).
-- להדביק את כל הקובץ ב-Supabase → SQL Editor → Run. בטוח להריץ יותר מפעם אחת.
-- לא משנה את push_tokens ולא נוגע באפליקציה: מכשירים עם גרסה 1.5 נכנסים לרשימה לבד.
--
-- איך זה עובד: כל פעם שמכשיר נרשם ל-push_tokens, טריגר שומר אותו גם ב-push_devices.
-- push_tokens ממשיך להחזיק רק את המכשיר האחרון לכל חשבון; push_devices זוכר את כולם
-- (עד 5 לחשבון). מכשיר שייך לחשבון אחד: מי שהתחבר בו אחרון.
-- הטבלה סגורה לדפדפן לגמרי (RLS בלי מדיניות). רק הפונקציות בשרת קוראות ממנה.

BEGIN;

CREATE TABLE IF NOT EXISTS public.push_devices (
  onesignal_player_id text PRIMARY KEY,            -- מכשיר אחד = בעלים אחד
  user_email          text NOT NULL,
  first_seen          timestamptz NOT NULL DEFAULT now(),
  last_seen           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_devices_email_idx
  ON public.push_devices (user_email, last_seen DESC);

-- רק service_role: RLS פעיל, בלי מדיניות, בלי הרשאות לתפקידי הדפדפן
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_devices FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_devices TO service_role;

CREATE OR REPLACE FUNCTION public.push_tokens_to_devices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.push_devices
     WHERE onesignal_player_id = OLD.onesignal_player_id
       AND user_email = OLD.user_email;
    RETURN NULL;
  END IF;

  IF NEW.onesignal_player_id IS NULL OR NEW.user_email IS NULL
     OR char_length(NEW.onesignal_player_id) NOT BETWEEN 8 AND 64 THEN
    RETURN NULL;
  END IF;

  -- מכשיר חדש → נוסף; מכשיר מוכר → מתעדכן; חשבון אחר באותו מכשיר → עובר אליו
  INSERT INTO public.push_devices AS d (onesignal_player_id, user_email, first_seen, last_seen)
  VALUES (NEW.onesignal_player_id, NEW.user_email, now(), now())
  ON CONFLICT (onesignal_player_id) DO UPDATE
    SET user_email = EXCLUDED.user_email,
        last_seen  = now(),
        first_seen = CASE WHEN d.user_email = EXCLUDED.user_email
                          THEN d.first_seen ELSE now() END;

  -- תקרה: 5 המכשירים שנראו אחרונים לכל חשבון
  DELETE FROM public.push_devices
   WHERE user_email = NEW.user_email
     AND onesignal_player_id IN (
       SELECT onesignal_player_id FROM public.push_devices
        WHERE user_email = NEW.user_email
        ORDER BY last_seen DESC, onesignal_player_id
        OFFSET 5);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- הרשמה של מתאמן לפוש לא נכשלת לעולם בגלל הרשימה הזאת
  RAISE WARNING 'push_tokens_to_devices: %', SQLERRM;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.push_tokens_to_devices() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_push_tokens_to_devices ON public.push_tokens;
CREATE TRIGGER trg_push_tokens_to_devices
  AFTER INSERT OR UPDATE OR DELETE ON public.push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.push_tokens_to_devices();

-- מילוי ראשוני מ-push_tokens. טלפון שרשום אצל שני חשבונות הולך לחשבון המאמן,
-- ואם אין מאמן ביניהם — למי שנרשם אחרון.
INSERT INTO public.push_devices (onesignal_player_id, user_email, first_seen, last_seen)
SELECT DISTINCT ON (t.onesignal_player_id)
       t.onesignal_player_id, t.user_email,
       COALESCE(t.updated_at, now()), COALESCE(t.updated_at, now())
  FROM public.push_tokens t
 WHERE t.onesignal_player_id IS NOT NULL AND t.user_email IS NOT NULL
   AND char_length(t.onesignal_player_id) BETWEEN 8 AND 64
 ORDER BY t.onesignal_player_id,
          (EXISTS (SELECT 1 FROM public.coaches c
                    WHERE lower(c.email) = lower(t.user_email))) DESC,
          t.updated_at DESC NULLS LAST
ON CONFLICT (onesignal_player_id) DO NOTHING;

COMMIT;

-- בדיקה (שורה אחת). מה שאמור לצאת כתוב בסוף כל שורה.
SELECT
  (SELECT count(*) FROM public.push_tokens WHERE onesignal_player_id IS NOT NULL)  AS tokens_rows,          -- ~57
  (SELECT count(DISTINCT onesignal_player_id) FROM public.push_tokens)             AS tokens_distinct_ids,  -- ~54
  (SELECT count(*) FROM public.push_devices)                                       AS devices_rows,         -- = tokens_distinct_ids
  (SELECT count(*) FROM public.push_tokens t
    WHERE t.onesignal_player_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.push_devices d
                       WHERE d.onesignal_player_id = t.onesignal_player_id))       AS ids_missing,          -- 0
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.push_devices'::regclass) AS rls_on,              -- true
  (SELECT count(*) FROM pg_policies WHERE tablename = 'push_devices')              AS policies,             -- 0
  has_table_privilege('authenticated', 'public.push_devices', 'SELECT')            AS browser_can_read,     -- false
  (SELECT tgenabled FROM pg_trigger
    WHERE tgname = 'trg_push_tokens_to_devices' AND NOT tgisinternal)              AS trigger_state,        -- O
  (SELECT prosecdef FROM pg_proc
    WHERE oid = 'public.push_tokens_to_devices()'::regprocedure)                   AS security_definer,     -- true
  (SELECT count(*) FROM public.push_tokens t JOIN public.push_devices d USING (onesignal_player_id)
    WHERE d.user_email <> t.user_email)                                            AS shared_phone_rows;    -- ~3
