-- ═══ 💊 תוספים — 2026-12-31 ═══
-- המאמן קובע לכל מתאמן רשימת תוספים (שם, כמות, מתי, באילו ימים, ושעת תזכורת).
-- המתאמן מסמן מה נלקח היום. מתאמן עצמאי (client_type='freelancer') מנהל רשימה לבד.
-- אין כאן המלצות ואין מינונים מהמערכת, ואין קשר לטבלאות הסייקל.
-- תוספת בלבד: לא משנה אף טבלה קיימת. בטוח להריץ יותר מפעם אחת.
-- עד שהטבלאות קיימות, המסכים באתר מסתירים את עצמם.

BEGIN;

-- ── הרשימה ──
CREATE TABLE IF NOT EXISTS public.supplements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_email text NOT NULL REFERENCES public.clients(email) ON UPDATE CASCADE ON DELETE CASCADE,
  kind         text NOT NULL DEFAULT 'other'
               CHECK (kind IN ('creatine','whey','omega','vitd','magnesium','zinc','other')),   -- התמונה
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  dose         text NOT NULL DEFAULT '' CHECK (char_length(dose) <= 60),
  timing       text NOT NULL DEFAULT '' CHECK (char_length(timing) <= 40),
  remind_at    time,                                                    -- ריק = בלי תזכורת
  days         smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'            -- 0 = ראשון
               CHECK (cardinality(days) BETWEEN 1 AND 7 AND days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  days_since   date,                                                    -- מתי שינו את ימי השבוע (הטריגר כותב)
  note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  reminded_on  date,                                                    -- היום שהתזכורת שלו כבר יצאה
  archived_at  timestamptz,                                             -- הוסר מהרשימה; הסימונים נשמרים
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_supplements_client ON public.supplements (client_email) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_supplements_remind ON public.supplements (remind_at) WHERE archived_at IS NULL AND remind_at IS NOT NULL;

-- שינוי ימי השבוע לא הופך ימים קודמים לשכחה ולא מאפס רצף, ושינוי שעת התזכורת
-- אחרי שכבר יצאה תזכורת מאפשר תזכורת נוספת באותו יום.
CREATE OR REPLACE FUNCTION public.supplements_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF NEW.days IS DISTINCT FROM OLD.days THEN NEW.days_since := (now() AT TIME ZONE 'Asia/Jerusalem')::date; END IF;
  IF NEW.remind_at IS DISTINCT FROM OLD.remind_at THEN NEW.reminded_on := NULL; END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.supplements_touch() FROM public, anon, authenticated;
CREATE OR REPLACE TRIGGER trg_supplements_touch BEFORE UPDATE ON public.supplements
  FOR EACH ROW EXECUTE FUNCTION public.supplements_touch();

-- ── הסימונים: שורה אחת למתאמן ליום ──
CREATE TABLE IF NOT EXISTS public.supplement_days (
  client_email text NOT NULL REFERENCES public.clients(email) ON UPDATE CASCADE ON DELETE CASCADE,
  date         date NOT NULL,
  taken        uuid[] NOT NULL DEFAULT '{}',
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_email, date)
);

-- ── מתג התזכורות של המתאמן. אין שורה = פועל ──
CREATE TABLE IF NOT EXISTS public.supplement_prefs (
  client_email text PRIMARY KEY REFERENCES public.clients(email) ON UPDATE CASCADE ON DELETE CASCADE,
  remind       boolean NOT NULL DEFAULT true
);

ALTER TABLE public.supplements      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_days  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_prefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.supplements, public.supplement_days, public.supplement_prefs FROM anon, authenticated;
GRANT SELECT ON public.supplements TO authenticated;
-- לפי עמודה: reminded_on ו-days_since כותב רק השרת, ותוסף לא עובר ממתאמן למתאמן
GRANT INSERT (client_email, kind, name, dose, timing, remind_at, days, note) ON public.supplements TO authenticated;
GRANT UPDATE (kind, name, dose, timing, remind_at, days, note, archived_at) ON public.supplements TO authenticated;
GRANT SELECT ON public.supplement_days TO authenticated;                 -- כתיבה רק דרך supplement_tick
GRANT SELECT, INSERT, UPDATE ON public.supplement_prefs TO authenticated;
GRANT ALL ON public.supplements, public.supplement_days, public.supplement_prefs TO service_role;

-- ── מי קורא: המתאמן, המאמן שלו (לפי clients.coach_email), סגן שהמתאמן הועבר אליו, והאדמין ──
DROP POLICY IF EXISTS sup_client_sel ON public.supplements;
CREATE POLICY sup_client_sel ON public.supplements FOR SELECT TO authenticated
  USING (client_email = (auth.jwt()->>'email'));
DROP POLICY IF EXISTS dep_sel_supplements ON public.supplements;
CREATE POLICY dep_sel_supplements ON public.supplements FOR SELECT TO authenticated
  USING (is_deputy_client(client_email));
DROP POLICY IF EXISTS sup_coach ON public.supplements;
CREATE POLICY sup_coach ON public.supplements FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clients c
                 WHERE c.email = supplements.client_email AND c.coach_email = (auth.jwt()->>'email'))
         OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (EXISTS (SELECT 1 FROM public.clients c
                      WHERE c.email = supplements.client_email AND c.coach_email = (auth.jwt()->>'email'))
              OR auth.email() = 'halel1201@gmail.com');

-- ── עצמאי: מוסיף ומעדכן רק לעצמו. client_type מוגן ב-guard_client_self_update ──
DROP POLICY IF EXISTS sup_self_ins ON public.supplements;
CREATE POLICY sup_self_ins ON public.supplements FOR INSERT TO authenticated
  WITH CHECK (client_email = (auth.jwt()->>'email')
              AND EXISTS (SELECT 1 FROM public.clients c
                          WHERE c.email = (auth.jwt()->>'email') AND c.client_type = 'freelancer'));
DROP POLICY IF EXISTS sup_self_upd ON public.supplements;
CREATE POLICY sup_self_upd ON public.supplements FOR UPDATE TO authenticated
  USING (client_email = (auth.jwt()->>'email')
         AND EXISTS (SELECT 1 FROM public.clients c
                     WHERE c.email = (auth.jwt()->>'email') AND c.client_type = 'freelancer'))
  WITH CHECK (client_email = (auth.jwt()->>'email'));

DROP POLICY IF EXISTS sd_client_sel ON public.supplement_days;
CREATE POLICY sd_client_sel ON public.supplement_days FOR SELECT TO authenticated
  USING (client_email = (auth.jwt()->>'email'));
DROP POLICY IF EXISTS dep_sel_supplement_days ON public.supplement_days;
CREATE POLICY dep_sel_supplement_days ON public.supplement_days FOR SELECT TO authenticated
  USING (is_deputy_client(client_email));
DROP POLICY IF EXISTS sd_coach_sel ON public.supplement_days;
CREATE POLICY sd_coach_sel ON public.supplement_days FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clients c
                 WHERE c.email = supplement_days.client_email AND c.coach_email = (auth.jwt()->>'email'))
         OR auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS sp_own ON public.supplement_prefs;
CREATE POLICY sp_own ON public.supplement_prefs FOR ALL TO authenticated
  USING (client_email = (auth.jwt()->>'email'))
  WITH CHECK (client_email = (auth.jwt()->>'email'));

-- ── סימון: המתאמן עצמו בלבד, תוסף שלו שעדיין ברשימה, היום או אתמול ──
-- פעולה אחת במסד, כדי ששני מכשירים שמסמנים יחד לא ידרסו זה את זה.
-- יום אחד קדימה ואחד נוסף אחורה: למתאמן שנמצא באזור זמן אחר.
CREATE OR REPLACE FUNCTION public.supplement_tick(p_id uuid, p_date date, p_on boolean)
RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  me   text := auth.jwt()->>'email';
  d    date := (now() AT TIME ZONE 'Asia/Jerusalem')::date;
  res  uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'לא מזוהה' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_date IS NULL OR p_on IS NULL OR p_date < d - 2 OR p_date > d + 1 THEN
    RAISE EXCEPTION 'אפשר לסמן רק את היום ואת אתמול' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM supplements s
                 WHERE s.id = p_id AND s.client_email = me AND s.archived_at IS NULL) THEN
    RAISE EXCEPTION 'התוסף לא נמצא ברשימה' USING ERRCODE = '42501';
  END IF;
  INSERT INTO supplement_days AS t (client_email, date, taken)
  VALUES (me, p_date, CASE WHEN p_on THEN ARRAY[p_id] ELSE '{}'::uuid[] END)
  ON CONFLICT (client_email, date) DO UPDATE
    SET taken = CASE WHEN p_on THEN array_append(array_remove(t.taken, p_id), p_id)
                     ELSE array_remove(t.taken, p_id) END,
        updated_at = now()
  RETURNING t.taken INTO res;
  RETURN res;
END $fn$;
REVOKE ALL ON FUNCTION public.supplement_tick(uuid, date, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.supplement_tick(uuid, date, boolean) TO authenticated;

-- ── תזכורות ── מה שהשעה שלו הגיעה בחצי השעה האחרונה (שעון ישראל), עוד לא סומן,
-- ועוד לא קיבל תזכורת היום. גם אתמול נבדק: תזכורת של 23:57 נשלחת אחרי חצות.
-- לא נשלח למי שהליווי או הגישה שלו הסתיימו, למוקפא, ולמי שכיבה את המתג.
CREATE OR REPLACE FUNCTION public.supplement_reminders_list()
RETURNS TABLE (id uuid, client_email text, name text, day date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
  WITH t AS (SELECT now() AT TIME ZONE 'Asia/Jerusalem' AS n)
  SELECT s.id, s.client_email, s.name, v.day
  FROM t
  CROSS JOIN LATERAL (VALUES (t.n::date), (t.n::date - 1)) AS v(day)
  JOIN supplements s ON s.archived_at IS NULL AND s.remind_at IS NOT NULL
    AND v.day + s.remind_at <= t.n AND v.day + s.remind_at > t.n - interval '30 minutes'
    AND extract(dow FROM v.day)::smallint = ANY (s.days)
    AND s.reminded_on IS DISTINCT FROM v.day
  JOIN clients c ON c.email = s.client_email
    AND (c.frozen_until IS NULL OR c.frozen_until < v.day)
    AND CASE WHEN c.client_type = 'freelancer' THEN c.access_until >= v.day
             ELSE c.coaching_end IS NULL OR c.coaching_end >= v.day END
  WHERE NOT EXISTS (SELECT 1 FROM supplement_prefs p WHERE p.client_email = s.client_email AND NOT p.remind)
    AND NOT EXISTS (SELECT 1 FROM supplement_days x
                    WHERE x.client_email = s.client_email AND x.date = v.day AND s.id = ANY (x.taken))
$fn$;

-- תופס ומסמן באותה פעולה: שתי ריצות חופפות לא ישלחו פעמיים. ids: כדי שהשרת
-- ישחרר תזכורת שהשליחה שלה נכשלה, והריצה הבאה תנסה שוב
CREATE OR REPLACE FUNCTION public.supplement_reminders_claim()
RETURNS TABLE (client_email text, names text[], ids uuid[])
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
  WITH up AS (
    UPDATE supplements s SET reminded_on = l.day
    FROM supplement_reminders_list() l
    WHERE s.id = l.id AND s.reminded_on IS DISTINCT FROM l.day
    RETURNING s.id, s.client_email, s.name, s.remind_at
  )
  SELECT up.client_email, array_agg(up.name ORDER BY up.remind_at, up.name), array_agg(up.id) FROM up GROUP BY up.client_email
$fn$;

REVOKE ALL ON FUNCTION public.supplement_reminders_list()  FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.supplement_reminders_claim() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.supplement_reminders_list()  TO service_role;
GRANT EXECUTE ON FUNCTION public.supplement_reminders_claim() TO service_role;

COMMIT;

-- ── המתזמן (להריץ בנפרד, רק בשחרור, אחרי פריסת supplement-remind) ──
-- כל 5 דקות, אבל הפונקציה נקראת רק כשיש למי לשלוח: ה-WHERE נבדק במסד ולא עולה כלום.
-- משכפל את הפקודה של checkin-reminder עם מפתח השרת ששמור ב-cron.job, כדי שהמפתח
-- לא ייכתב בריפו (הריפו ציבורי):
--
-- SELECT cron.schedule('supplement-remind-5min', '*/5 * * * *',
--   regexp_replace(replace((SELECT command FROM cron.job WHERE jobname = 'checkin-reminder-daily'),
--     '/functions/v1/checkin-reminder', '/functions/v1/supplement-remind'), ';\s*$', '')
--   || ' WHERE EXISTS (SELECT 1 FROM public.supplement_reminders_list())');
