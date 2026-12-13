-- ═══ 🔒 אבטחה, שלב ב׳ — ההידוק — 2026-12-02 ═══
--
-- להפעיל רק אחרי ש:
--   • 2026-12-02a_security_additive.sql הופעל,
--   • הפונקציות push-send / admin / studio-coach / autopilot ... עלו,
--   • coach.html / dashboard.html / admin.html החדשים באוויר, ועבר מספיק
--     זמן (24–48 שעות) כדי שדפים פתוחים ישנים ירועננו.
-- פרטים ובדיקות: supabase/SECURITY-ROLLOUT.md
--
-- מה שנסגר כאן שובר את הדפדפן *הישן* בלבד:
--   • coach.html ישן כותב יתרה ל-coach_tokens ומפעיל מאמן אוטומטי בעצמו.
--   • coach.html / dashboard.html ישנים קוראים push_tokens של אחרים.
-- הדפדפן החדש עושה את שניהם דרך spend_tokens / buy_autopilot_hours / push-send.
--
-- הרצה חוזרת בטוחה.


-- ══ 1. coaches: המאמן האוטומטי עובר לשרת ══
-- אותה פונקציה כמו ב-02a, בלי שלוש עמודות המאמן האוטומטי ברשימת ההיתר.
-- הפעלה והארכה — רק buy_autopilot_hours (SECURITY DEFINER, עם חיוב).
-- כיבוי (deactivateAutopilot ב-coach.html) נשאר מותר: autopilot_active → false.

CREATE OR REPLACE FUNCTION guard_coach_privileged()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
  caller  text := auth.jwt() ->> 'email';
  allowed text[] := ARRAY[
    'name', 'phone',
    'brand_color', 'tagline', 'app_name', 'logo_url', 'cover_url',
    'icon_frame_color', 'icon_src_url', 'app_icon_url',
    'plans', 'plan_prices',
    'biz_type', 'biz_number', 'biz_address', 'biz_phone', 'vat_rate',
    'referral_enabled', 'referral_reward',
    'updated_at'
  ];
  n jsonb := to_jsonb(NEW);
  o jsonb;
  k text;
BEGIN
  -- שרת (service_role / SECURITY DEFINER) והבעלים — ללא הגבלה
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF caller = 'halel1201@gmail.com' THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS DISTINCT FROM 'pending' THEN
      RAISE EXCEPTION 'מאמן חדש נפתח כממתין לאישור' USING ERRCODE = '42501';
    END IF;
    FOREACH k IN ARRAY ARRAY['premium_until', 'license_start', 'license_end', 'autopilot_until',
                             'presenter_free_until', 'recommended_rank', 'recommended_note'] LOOP
      IF (n ->> k) IS NOT NULL THEN
        RAISE EXCEPTION 'אין הרשאה לקבוע את השדה %', k USING ERRCODE = '42501';
      END IF;
    END LOOP;
    FOREACH k IN ARRAY ARRAY['autopilot_active', 'is_presenter', 'referral_rewarded'] LOOP
      IF COALESCE((n ->> k)::boolean, false) THEN
        RAISE EXCEPTION 'אין הרשאה לקבוע את השדה %', k USING ERRCODE = '42501';
      END IF;
    END LOOP;
    FOREACH k IN ARRAY ARRAY['presenter_first_pct', 'presenter_recurring_pct'] LOOP
      IF COALESCE((n ->> k)::numeric, 0) <> 0 THEN
        RAISE EXCEPTION 'אין הרשאה לקבוע את השדה %', k USING ERRCODE = '42501';
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  o := to_jsonb(OLD);
  FOR k IN SELECT jsonb_object_keys(n) LOOP
    CONTINUE WHEN (n -> k) IS NOT DISTINCT FROM (o -> k);
    CONTINUE WHEN k = ANY (allowed);
    CONTINUE WHEN k = 'referral_code' AND (o ->> k) IS NULL;
    CONTINUE WHEN k = 'referred_by_code' AND (o ->> k) IS NULL AND OLD.role = 'pending';
    -- כיבוי מותר תמיד; הדלקה רק דרך buy_autopilot_hours
    CONTINUE WHEN k = 'autopilot_active' AND (n ->> k) = 'false';
    RAISE EXCEPTION 'אין הרשאה לשנות את השדה %', k USING ERRCODE = '42501';
  END LOOP;
  RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION guard_coach_privileged() FROM public, anon, authenticated;


-- ══ 2. coach_tokens: המאמן כבר לא כותב יתרה ══
-- ניכוי: spend_tokens · החזר: refund_tokens · רכישת מאמן אוטומטי:
-- buy_autopilot_hours · טעינה וקביעה: grant_coach_tokens / set_coach_tokens
-- (בעלים). קריאת היתרה (ct_own_sel) וניהול הבעלים (ct_admin_all) נוספו ב-02a.
DROP POLICY IF EXISTS "coach tokens insert own" ON coach_tokens;
DROP POLICY IF EXISTS "coach tokens update own" ON coach_tokens;
-- token_usage: היומן נכתב רק מהפעולות בשרת (SECURITY DEFINER). שורה שמאמן
-- כותב לעצמו מהדפדפן היא זיוף היסטוריה — הדפים החדשים לא כותבים לשם.
-- נשארים: tu_coach_read (קריאה של השורות שלי) ו-tu_admin_all (בעלים).
DROP POLICY IF EXISTS tu_coach_insert ON token_usage;


-- ══ 3. push_tokens: מזהה מכשיר רק למי שצריך ══
-- pt_sel היה USING (true): כל משתמש מחובר קרא את מזהי המכשיר של כולם.
-- השליחה עברה ל-push-send (מפתח השרת), ולכן נשאר: השורה שלי (נדרשת גם
-- ל-upsert של הרישום), המאמן של המתאמן, הבעלים, וסגן דרך
-- dep_sel_push_tokens (is_deputy_client — מתוקן ב-02a, נשאר כמו שהוא).
DROP POLICY IF EXISTS pt_sel ON push_tokens;
CREATE POLICY pt_sel ON push_tokens FOR SELECT TO authenticated
  USING (user_email = (auth.jwt()->>'email')
         OR EXISTS (SELECT 1 FROM clients c
                     WHERE c.email = push_tokens.user_email
                       AND c.coach_email = (auth.jwt()->>'email'))
         OR auth.email() = 'halel1201@gmail.com');


-- ══ 4. food_items / recipes: כתיבה — הבעלים בלבד ══
-- fi_write / rec_write היו FOR ALL USING (true): כל משתמש מחובר יכול היה
-- למחוק או לשנות את מאגר המזון והמתכונים של כולם. הכתיבה היחידה בקוד היא
-- ב-admin.html (עורך המאגר והמתכונים). הקריאה (dashboard.html,
-- index.html) נשמרת: מדיניות SELECT מפורשת למחוברים, כי fi_write/rec_write
-- היו גם מדיניות הקריאה שלהם. קריאה של אורחים — במדיניות נפרדת קיימת,
-- שלא נוגעים בה.
DROP POLICY IF EXISTS fi_write ON food_items;
DROP POLICY IF EXISTS fi_auth_read ON food_items;
CREATE POLICY fi_auth_read ON food_items FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS fi_admin_write ON food_items;
CREATE POLICY fi_admin_write ON food_items FOR ALL TO authenticated
  USING (auth.email() = 'halel1201@gmail.com')
  WITH CHECK (auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS rec_write ON recipes;
DROP POLICY IF EXISTS rec_auth_read ON recipes;
CREATE POLICY rec_auth_read ON recipes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS rec_admin_write ON recipes;
CREATE POLICY rec_admin_write ON recipes FOR ALL TO authenticated
  USING (auth.email() = 'halel1201@gmail.com')
  WITH CHECK (auth.email() = 'halel1201@gmail.com');


-- ══ 5. coach_sales: מי רשאי להוסיף מכירה ══
-- cs_ins היה WITH CHECK (true): כל אחד יכול היה לרשום "מכירות" לכל מאמן.
-- הכתיבות בקוד:
--   • coach.html → saveManualIncome: coach_email = המאמן ('manual')
--   • dashboard.html → selectRenewalPlan: המתאמן, status 'lead', למאמן שלו
--   • lead-capture (Edge Function, מפתח שרת) — לא מושפע
DROP POLICY IF EXISTS cs_ins ON coach_sales;
CREATE POLICY cs_ins ON coach_sales FOR INSERT TO authenticated
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR coach_email = (auth.jwt()->>'email')
    OR (client_email = (auth.jwt()->>'email')
        AND status = 'lead'
        AND EXISTS (SELECT 1 FROM clients c
                     WHERE c.email = (auth.jwt()->>'email')
                       AND c.coach_email = coach_sales.coach_email)));


-- ══ 6. clients: מי רשאי לפתוח מתאמן ══
-- cl_ins דרש רק coach_email = הקורא — כלומר כל משתמש מחובר יכול היה
-- "לרשום כמתאמן שלו" כל מייל שעוד אין לו שורה, ולקבל דרך זה גישת מאמן
-- (ובשילוב עם פונקציית admin — לקבוע לו סיסמה; נסגר גם שם).
-- הכתיבות בקוד:
--   • coach.html → addClient: מאמן עם עריכה (בכיר / בעל סטודיו / אדמין) —
--     בדיוק caller_is_lead_coach(). סגן ומאמן רגיל ממילא חסומים בפאנל.
--   • admin.html → הבעלים.
--   • request_freelancer / redeem_promo / approve_freelancer — SECURITY
--     DEFINER, לא עוברות דרך המדיניות הזאת.
-- מאמן שמוסיף את עצמו כמתאמן (קישור "מסך מתאמן" בפאנל) — עדיין מותר.
DROP POLICY IF EXISTS cl_ins ON clients;
CREATE POLICY cl_ins ON clients FOR INSERT TO authenticated
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR (coach_email = (auth.jwt()->>'email')
        AND caller_is_lead_coach()
        AND lower(email) <> 'halel1201@gmail.com'));


-- ══ בדיקה ══
SELECT
  (SELECT count(*) FROM pg_policies WHERE tablename = 'coach_tokens'
     AND policyname IN ('coach tokens insert own', 'coach tokens update own')) AS מדיניות_כתיבה_ישנה_0,
  (SELECT qual FROM pg_policies WHERE tablename = 'push_tokens' AND policyname = 'pt_sel') AS pt_sel,
  (SELECT count(*) FROM pg_policies WHERE tablename IN ('food_items', 'recipes')
     AND policyname IN ('fi_write', 'rec_write'))                                    AS כתיבה_פתוחה_0,
  (SELECT count(*) FROM pg_policies WHERE tablename = 'token_usage'
     AND policyname = 'tu_coach_insert')                                             AS כתיבת_יומן_מהדפדפן_0;
