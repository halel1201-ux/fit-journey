-- 2026-12-21_wa_alerts.sql
-- התראת וואטסאפ למאמן: הודעה של מתאמן בצ'אט באפליקציה שלא נענתה X דקות (ברירת מחדל 30)
-- → וואטסאפ אחד למאמן מהמספר העסקי (Kapso). תשובה שלו בוואטסאפ חוזרת לצ'אט באפליקציה.
-- להדביק ב-Supabase → SQL Editor → Run. בטוח להריץ יותר מפעם אחת.
--
-- למה טבלה נפרדת ולא עמודות ב-coaches: מדיניות co_sel מאפשרת לכל משתמש מחובר (גם מתאמן)
-- לקרוא את כל השורות של coaches. מספר הטלפון להתראות לא צריך להיות חשוף ככה.
-- המספר עצמו לא נכתב כאן (הריפו ציבורי) — המאמן מזין אותו בפאנל ומאמת אותו.
--
-- אימות: מספר פעיל רק כש-phone = verified_phone. את verified_phone כותב רק השרת (wa-inbound),
-- אחרי שהגיעה מהמספר הזה הודעת וואטסאפ עם הקוד (FJ 123456). הדפדפן לא יכול לכתוב אותו.

BEGIN;

-- ── הגדרות לכל מאמן: רק המאמן עצמו (או האדמין) קורא ומשנה ──────────
CREATE TABLE IF NOT EXISTS public.coach_wa_settings (
  coach_email    text PRIMARY KEY,
  enabled        boolean NOT NULL DEFAULT false,
  phone          text CHECK (phone IS NULL OR phone ~ '^[1-9][0-9]{9,14}$'),   -- ספרות בלבד, 972…
  minutes        integer NOT NULL DEFAULT 30 CHECK (minutes BETWEEN 5 AND 720),
  verify_code    text CHECK (verify_code IS NULL OR verify_code ~ '^[0-9]{6}$'),
  verified_phone text,                                                   -- רק השרת כותב
  verified_at    timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR phone IS NOT NULL)
);
-- מספר מאומת שייך למאמן אחד בלבד
CREATE UNIQUE INDEX IF NOT EXISTS coach_wa_settings_verified_phone_uq
  ON public.coach_wa_settings (verified_phone) WHERE verified_phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS coach_wa_settings_phone_idx ON public.coach_wa_settings (phone);

ALTER TABLE public.coach_wa_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coach_wa_settings FROM anon, authenticated;
GRANT SELECT ON public.coach_wa_settings TO authenticated;
-- הרשאות לפי עמודה: verified_phone / verified_at לא ברשימה
GRANT INSERT (coach_email, enabled, phone, minutes, verify_code, updated_at) ON public.coach_wa_settings TO authenticated;
GRANT UPDATE (coach_email, enabled, phone, minutes, verify_code, updated_at) ON public.coach_wa_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_wa_settings TO service_role;

DROP POLICY IF EXISTS cws_sel ON public.coach_wa_settings;
DROP POLICY IF EXISTS cws_ins ON public.coach_wa_settings;
DROP POLICY IF EXISTS cws_upd ON public.coach_wa_settings;
CREATE POLICY cws_sel ON public.coach_wa_settings FOR SELECT TO authenticated
  USING (coach_email = (auth.jwt() ->> 'email') OR auth.email() = 'halel1201@gmail.com');
-- רק מי שבאמת מאמן (שורה ב-coaches) — לא מתאמן או ליד
CREATE POLICY cws_ins ON public.coach_wa_settings FOR INSERT TO authenticated
  WITH CHECK (
    (coach_email = (auth.jwt() ->> 'email')
      AND EXISTS (SELECT 1 FROM public.coaches c WHERE c.email = (auth.jwt() ->> 'email')))
    OR auth.email() = 'halel1201@gmail.com');
CREATE POLICY cws_upd ON public.coach_wa_settings FOR UPDATE TO authenticated
  USING (coach_email = (auth.jwt() ->> 'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (coach_email = (auth.jwt() ->> 'email') OR auth.email() = 'halel1201@gmail.com');

-- ── כל התראה שיצאה (או נכשלה) — לשרת בלבד ───────────────────────────
CREATE TABLE IF NOT EXISTS public.wa_alerts (
  id                 bigserial PRIMARY KEY,
  coach_email        text NOT NULL,
  client_email       text NOT NULL,
  trigger_message_id uuid,                       -- ההודעה הראשונה שלא נענתה בסבב
  to_phone           text NOT NULL,
  wamid              text UNIQUE,                -- מזהה ההודעה אצל Meta; לפיו מזהים "השב"
  -- pending = נתפס ונשלח עכשיו · sent · answered · failed = נדחה (ינסו שוב, עד 3)
  -- unknown = timeout / 5xx — ייתכן שיצא, לכן לא שולחים שוב
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'answered', 'failed', 'unknown')),
  error              text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  answered_at        timestamptz
);
-- סבב אחד = התראה אחת: שתי ריצות חופפות לא ישלחו פעמיים (רק שורות 'failed' חוזרות)
CREATE UNIQUE INDEX IF NOT EXISTS wa_alerts_round_uq
  ON public.wa_alerts (coach_email, client_email, trigger_message_id) WHERE status <> 'failed';
CREATE INDEX IF NOT EXISTS wa_alerts_coach_client_idx ON public.wa_alerts (coach_email, client_email, created_at DESC);
CREATE INDEX IF NOT EXISTS wa_alerts_phone_idx ON public.wa_alerts (to_phone, created_at DESC);

ALTER TABLE public.wa_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_alerts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_alerts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.wa_alerts_id_seq TO service_role;

-- ── תשובות שהגיעו מוואטסאפ: מונע כפילות כש-Kapso שולח שוב, וזוכר לאיזו התראה שייכו ──
CREATE TABLE IF NOT EXISTS public.wa_alert_replies (
  wamid      text PRIMARY KEY,
  alert_id   bigint REFERENCES public.wa_alerts(id) ON DELETE SET NULL,
  message_id uuid,
  from_phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wa_alert_replies_phone_idx ON public.wa_alert_replies (from_phone, created_at DESC);

ALTER TABLE public.wa_alert_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_alert_replies FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_alert_replies TO service_role;

COMMIT;

-- ── המתזמן (להריץ בנפרד, רק בשחרור) ──────────────────────────────────
-- כל 5 דקות. משכפל את הפקודה של checkin-reminder (כולל מפתח השרת שכבר שמור ב-cron.job),
-- כדי שהמפתח לא ייכתב בריפו:
--
-- SELECT cron.schedule('wa-escalate-5min', '*/5 * * * *',
--   replace((SELECT command FROM cron.job WHERE jobname = 'checkin-reminder-daily'),
--           '/functions/v1/checkin-reminder', '/functions/v1/wa-escalate'));
