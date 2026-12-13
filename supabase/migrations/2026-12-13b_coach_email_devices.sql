-- ══ שינוי מייל של מאמן מעביר גם את המכשירים שלו ══
--
-- push_devices (2026-12-13_push_devices.sql) מחזיק את המכשירים לפי מייל.
-- שינוי מייל של מתאמן כבר מכוסה: rename_client_email מעדכן כל עמודת
-- user_email בסכימה, כולל push_devices.
-- שינוי מייל של מאמן (admin.html ← saveCoachInfo) מעדכן רק את ההתחברות
-- ואת שורת coaches, ולכן ההתראות למאמן (טייס אוטומטי, שליחה ידנית)
-- הלכו לכתובת הישנה עד שהאפליקציה נפתחה שוב.
--
-- התיקון: טריגר על שינוי העמודה email ב-coaches שמעביר את המכשירים.
-- בלי DROP: CREATE OR REPLACE TRIGGER (Postgres 14+). הרצה חוזרת בטוחה.

CREATE OR REPLACE FUNCTION public.coach_email_to_devices()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
BEGIN
  UPDATE public.push_devices
     SET user_email = NEW.email
   WHERE user_email = OLD.email;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- שינוי המייל עצמו לא נכשל בגלל טבלת המכשירים
  RAISE WARNING 'coach_email_to_devices: %', SQLERRM;
  RETURN NULL;
END $fn$;

REVOKE ALL ON FUNCTION public.coach_email_to_devices() FROM public, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_coach_email_to_devices
  AFTER UPDATE OF email ON public.coaches
  FOR EACH ROW
  WHEN (OLD.email IS DISTINCT FROM NEW.email AND NEW.email IS NOT NULL)
  EXECUTE FUNCTION public.coach_email_to_devices();

-- בדיקה
SELECT
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_coach_email_to_devices') AS trigger_ok,
  (SELECT prosecdef FROM pg_proc WHERE proname = 'coach_email_to_devices')       AS security_definer,
  has_function_privilege('authenticated', 'public.coach_email_to_devices()', 'EXECUTE') AS browser_can_call;
