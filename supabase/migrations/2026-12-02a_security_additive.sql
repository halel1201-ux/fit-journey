-- ═══ 🔒 אבטחה, שלב א׳ — תוספות בלבד — 2026-12-02 ═══
--
-- הממצאים (נבדקו מול המסד החי בשאילתות קריאה בלבד):
--   1. כל משתמש מחובר יכול לכתוב לשורת coaches של עצמו כל תפקיד —
--      'studio_owner', 'senior', 'admin' — ורישיון, פרימיום וכל שדה בתשלום.
--      מזה נגזרו השתלטות על חשבונות (studio-coach / admin) וקריאת שאלוני קליטה.
--   2. client_deputies / coach_deputies: "אני הבכיר" נבדק רק מול מה שהקורא
--      כתב בעצמו. כל אחד יכול היה להצמיד לעצמו כל מתאמן ולקרוא את כל התיק.
--   3. טוקנים: הדפדפן כתב יתרה מוחלטת ל-coach_tokens — כל מאמן קבע לעצמו יתרה.
--   4. studios / studio_coaches: בעל סטודיו קבע לעצמו תקרות, וצירף מאמנים
--      ישירות בלי לעבור את התקרה.
--
-- למה שני קבצים: הקובץ הזה מוסיף, ואינו שובר את הפאנל שרץ היום. כל מה
-- שהדפדפן הנוכחי עדיין עושה בעצמו (ניכוי טוקנים, הפעלת מאמן אוטומטי)
-- ממשיך לעבוד עד שהדפדפן החדש עולה. ההידוק עצמו — ב-02b, אחרי.
--
-- הרצה חוזרת בטוחה. סדר ההפעלה המלא: supabase/SECURITY-ROLLOUT.md
--
-- זיהוי "שרת" בטריגרים: current_user אינו 'authenticated'/'anon' כשהכתיבה
-- מגיעה מ-Edge Function עם מפתח השרת (service_role) או מתוך פונקציית
-- SECURITY DEFINER (בעלת הפונקציה) — אותו כלל כמו guard_client_self_update.
-- פונקציות כאלה עושות בדיקות משלהן, ולכן הטריגר לא חוסם אותן.


-- ══ 1. coaches: תפקיד ושדות בתשלום — רק הבעלים או השרת ══
--
-- מאמן ממשיך לערוך בעצמו את מה שהפאנל באמת עורך (נבדק מול כל כתיבה
-- ל-coaches ב-coach.html וב-coach-signup.html):
--   name, phone ............................ פרטים אישיים (saveCoachPersonalInfo), הרשמה חוזרת
--   brand_color, tagline, app_name, logo_url, cover_url,
--   icon_frame_color, icon_src_url, app_icon_url ..... מיתוג (saveBranding)
--   plans .................................. מסלולים לחידוש (savePlans)
--   plan_prices, biz_type, biz_number, biz_address,
--   biz_phone, vat_rate .................... פרטי עסק ומחירון (saveBusinessDetails)
--   referral_enabled, referral_reward ...... חבר מביא חבר של המתאמנים (saveReferralSettings)
--   referral_code — רק פעם אחת, כשעוד אין (renderCoachReferral)
--   referred_by_code — רק כשאין ורק בחשבון ממתין (הרשמה חוזרת)
--   autopilot_active / autopilot_until / autopilot_plan — זמנית! הדפדפן
--     הנוכחי מפעיל את המאמן האוטומטי בעצמו. ב-02b זה עובר ל-buy_autopilot_hours
--     ונשאר למאמן רק לכבות (autopilot_active → false).
--
-- כל השאר חסום למאמן על השורה של עצמו, ובראשם:
--   role, email ............................ תפקיד והתחברות — רק הבעלים
--   license_start, license_end, premium_until .. רישיון ופרימיום בתשלום
--   is_presenter, presenter_* .............. עמלות פרזנטור
--   recommended_rank, recommended_note ..... "מאמנים מומלצים" — ידני של הבעלים
--   referral_rewarded ...................... הבונוס על הפניית מאמן ניתן פעם אחת
--   acq_source, acq_ref .................... שיוך שיווקי שהבעלים קובע
-- רשימת היתר היא allowlist: עמודה חדשה שמאמן צריך לערוך — להוסיף אותה
-- כאן (ואת אותה רשימה ב-02b), אחרת העדכון ייכשל עם שם העמודה בהודעה.
--
-- הוספת שורה (coach-signup) — רק role='pending', ובלי שדות בתשלום.
-- שורת מאמן רגיל לסגן נוצרת ב-activate_deputy_coach (SECURITY DEFINER) —
-- לא מושפעת.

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
    'autopilot_active', 'autopilot_until', 'autopilot_plan',   -- זמני, נסגר ב-02b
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
    -- הרשמה עצמית פותחת שורה ממתינה בלבד. התפקיד נקבע באישור הבעלים.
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

  -- UPDATE: רק מה שברשימה, וכמה חריגים חד-פעמיים
  o := to_jsonb(OLD);
  FOR k IN SELECT jsonb_object_keys(n) LOOP
    CONTINUE WHEN (n -> k) IS NOT DISTINCT FROM (o -> k);
    CONTINUE WHEN k = ANY (allowed);
    CONTINUE WHEN k = 'referral_code' AND (o ->> k) IS NULL;
    CONTINUE WHEN k = 'referred_by_code' AND (o ->> k) IS NULL AND OLD.role = 'pending';
    RAISE EXCEPTION 'אין הרשאה לשנות את השדה %', k USING ERRCODE = '42501';
  END LOOP;
  RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION guard_coach_privileged() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_coach_privileged ON coaches;
CREATE TRIGGER trg_guard_coach_privileged
  BEFORE INSERT OR UPDATE ON coaches
  FOR EACH ROW EXECUTE FUNCTION guard_coach_privileged();


-- ══ 2. studios: התקרות נקבעות ע"י הבעלים ══
-- st_all מתיר לבעל הסטודיו לכתוב כל עמודה בשורה שלו, כולל client_capacity
-- ו-coach_capacity — ו-studio-coach סופר מולן. התקרה עולה רק כשהבעלים
-- מאשר חבילה (admin.html → approveStudioDlc).
-- coach.html פותח סטודיו עם 50/1 — בדיוק מה שנכפה כאן, כך ששום דבר לא משתנה.

CREATE OR REPLACE FUNCTION guard_studio_capacity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF (auth.jwt() ->> 'email') = 'halel1201@gmail.com' THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.client_capacity := 50;   -- תקרות הבסיס (ראו 2026-07-07_studio_module.sql)
    NEW.coach_capacity  := 1;
    RETURN NEW;
  END IF;

  IF NEW.client_capacity IS DISTINCT FROM OLD.client_capacity
     OR NEW.coach_capacity IS DISTINCT FROM OLD.coach_capacity
     OR NEW.owner_email IS DISTINCT FROM OLD.owner_email THEN
    RAISE EXCEPTION 'תקרות הסטודיו נקבעות ע"י בעל הפלטפורמה' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION guard_studio_capacity() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_studio_capacity ON studios;
CREATE TRIGGER trg_guard_studio_capacity
  BEFORE INSERT OR UPDATE ON studios
  FOR EACH ROW EXECUTE FUNCTION guard_studio_capacity();

-- ── studio_coaches: קישור מאמן לסטודיו — רק דרך studio-coach ──
-- scoach_all נתן לבעל הסטודיו לכתוב קישורים ישירות, כלומר לעקוף את
-- תקרת המאמנים (שנבדקת רק בפונקציה) ולצרף לסטודיו כל מאמן במערכת.
-- הדפדפן אינו כותב לטבלה הזו בכלל (coach.html רק קורא); create / remove
-- רצות בפונקציה עם מפתח השרת. קריאה — scoach_sel, ללא שינוי.
DROP POLICY IF EXISTS scoach_all ON studio_coaches;
DROP POLICY IF EXISTS scoach_admin_all ON studio_coaches;
CREATE POLICY scoach_admin_all ON studio_coaches FOR ALL TO authenticated
  USING (auth.email() = 'halel1201@gmail.com')
  WITH CHECK (auth.email() = 'halel1201@gmail.com');


-- ══ 3. is_deputy_client: הבכיר חייב להיות באמת המאמן של המתאמן ══
-- עד היום: "הלקוח הונגש לי" = שורה ב-client_deputies + שורה פעילה
-- ב-coach_deputies עם אותו senior_email. את שתיהן כל משתמש יכול היה לכתוב
-- בעצמו (senior_email = הוא), לכל מתאמן — ולקרוא תוכניות, יומנים, תמונות,
-- צ'אט, תשלומים. עכשיו ה-senior_email חייב להיות clients.coach_email של
-- המתאמן. זה בדיוק מה שהפאנל עושה: coach.html מצמיד רק מתאמנים שה-coach_email
-- שלהם הוא המאמן (loadClients), ו-admin.html כותב senior_email = c.coach_email.
-- סטודיו: מתאמני סטודיו נראים למאמני הסטודיו דרך cl_studio_coach_sel, לא
-- דרך סגנות, ולכן לא מושפעים.
-- הפונקציה נקראת בתוך מדיניות של clients עצמה — SECURITY DEFINER (בעלת
-- הטבלאות) קוראת בלי RLS, ולכן אין רקורסיה.

CREATE OR REPLACE FUNCTION is_deputy_client(p_client text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM client_deputies cd
    JOIN coach_deputies  d
      ON d.deputy_email = cd.deputy_email
     AND d.senior_email = cd.senior_email
     AND d.active
    JOIN clients c
      ON c.email = cd.client_email
     AND c.coach_email = cd.senior_email
    WHERE cd.client_email = p_client
      AND cd.deputy_email = (auth.jwt()->>'email')
  );
$$;
REVOKE ALL ON FUNCTION is_deputy_client(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION is_deputy_client(text) TO authenticated;

COMMENT ON FUNCTION is_deputy_client(text) IS
  'האם הלקוח הונגש למשתמש הנוכחי כסגן: הבכיר הוא המאמן של הלקוח, והסגן פעיל אצלו';


-- ══ 4. מי רשאי למנות סגנים ולפתוח מתאמנים ══
-- מאמן "מוביל": senior / studio_owner / admin — אותם תפקידים שהפאנל נותן
-- להם עריכה (canEdit ב-coach.html). אחרי סעיף 1 התפקיד כבר לא נקבע ע"י
-- המשתמש, ולכן אפשר לסמוך עליו. משמש כאן ובמדיניות cl_ins שב-02b.

CREATE OR REPLACE FUNCTION caller_is_lead_coach()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM coaches
                  WHERE email = (auth.jwt()->>'email')
                    AND role IN ('senior', 'studio_owner', 'admin'));
$$;
REVOKE ALL ON FUNCTION caller_is_lead_coach() FROM public, anon;
GRANT EXECUTE ON FUNCTION caller_is_lead_coach() TO authenticated;


-- ══ 5. coach_deputies: רק מאמן מוביל ממנה, ורק בשם עצמו ══
-- dep_senior_all (ALL) מפוצלת: קריאה ומחיקה כמו קודם; הוספה ועדכון
-- דורשים שהקורא מאמן מוביל, שהסגן אינו הוא עצמו ואינו הבעלים.
-- coach.html → addDeputy / toggleDeputy / removeDeputy עוברים כמו היום.
-- dep_deputy_sel (הסגן רואה את השורה שלו) — ללא שינוי.

DROP POLICY IF EXISTS dep_senior_all ON coach_deputies;

DROP POLICY IF EXISTS dep_senior_sel ON coach_deputies;
CREATE POLICY dep_senior_sel ON coach_deputies FOR SELECT TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS dep_senior_ins ON coach_deputies;
CREATE POLICY dep_senior_ins ON coach_deputies FOR INSERT TO authenticated
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR (senior_email = (auth.jwt()->>'email')
        AND caller_is_lead_coach()
        AND lower(deputy_email) <> lower(senior_email)
        AND lower(deputy_email) <> 'halel1201@gmail.com'));

DROP POLICY IF EXISTS dep_senior_upd ON coach_deputies;
CREATE POLICY dep_senior_upd ON coach_deputies FOR UPDATE TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR (senior_email = (auth.jwt()->>'email')
        AND caller_is_lead_coach()
        AND lower(deputy_email) <> lower(senior_email)
        AND lower(deputy_email) <> 'halel1201@gmail.com'));

DROP POLICY IF EXISTS dep_senior_del ON coach_deputies;
CREATE POLICY dep_senior_del ON coach_deputies FOR DELETE TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');


-- ══ 6. client_deputies: הצמדה רק של מתאמן שלי, לסגן שלי ══
-- coach.html (setClientDeputy / toggleClientDeputy) מצמיד מתאמנים מהרשימה
-- של המאמן (coach_email = המאמן) לסגן מהרשימה שלו — עובר כמו היום.
-- admin.html כותב בשם הבעלים — עובר.

DROP POLICY IF EXISTS cldep_senior_all ON client_deputies;

DROP POLICY IF EXISTS cldep_senior_sel ON client_deputies;
CREATE POLICY cldep_senior_sel ON client_deputies FOR SELECT TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS cldep_senior_ins ON client_deputies;
CREATE POLICY cldep_senior_ins ON client_deputies FOR INSERT TO authenticated
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR (senior_email = (auth.jwt()->>'email')
        AND EXISTS (SELECT 1 FROM clients c
                     WHERE c.email = client_deputies.client_email
                       AND c.coach_email = (auth.jwt()->>'email'))
        AND EXISTS (SELECT 1 FROM coach_deputies d
                     WHERE d.senior_email = (auth.jwt()->>'email')
                       AND d.deputy_email = client_deputies.deputy_email)));

DROP POLICY IF EXISTS cldep_senior_upd ON client_deputies;
CREATE POLICY cldep_senior_upd ON client_deputies FOR UPDATE TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (
    auth.email() = 'halel1201@gmail.com'
    OR (senior_email = (auth.jwt()->>'email')
        AND EXISTS (SELECT 1 FROM clients c
                     WHERE c.email = client_deputies.client_email
                       AND c.coach_email = (auth.jwt()->>'email'))
        AND EXISTS (SELECT 1 FROM coach_deputies d
                     WHERE d.senior_email = (auth.jwt()->>'email')
                       AND d.deputy_email = client_deputies.deputy_email)));

DROP POLICY IF EXISTS cldep_senior_del ON client_deputies;
CREATE POLICY cldep_senior_del ON client_deputies FOR DELETE TO authenticated
  USING (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');


-- ══ 7. טוקנים של מאמן — רק דרך פעולות בשרת ══
-- אותו עיקרון כמו אצל העצמאי (2026-10-03_self_builder.sql): כל ניכוי נרשם
-- ביומן, והחזר מותר רק לניכוי אמיתי של הקורא, פעם אחת, בחלון קצר.
-- "להוסיף סכום ליתרה" מהדפדפן הוא מכונה לייצור טוקנים.

CREATE TABLE IF NOT EXISTS coach_token_spends (
  id           bigserial PRIMARY KEY,
  coach_email  text        NOT NULL,
  amount       int         NOT NULL CHECK (amount > 0),
  kind         text,
  label        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  refunded_at  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_cots_coach ON coach_token_spends (coach_email, created_at DESC);
ALTER TABLE coach_token_spends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cots_read ON coach_token_spends;
CREATE POLICY cots_read ON coach_token_spends FOR SELECT TO authenticated
  USING (coach_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');
-- אין מדיניות כתיבה: כתיבה רק דרך הפעולות למטה (SECURITY DEFINER)
REVOKE ALL ON coach_token_spends FROM anon, authenticated;
GRANT SELECT ON coach_token_spends TO authenticated;
REVOKE ALL ON SEQUENCE coach_token_spends_id_seq FROM anon, authenticated;

-- ── spend_tokens: זהה לגרסה של 2026-10-16_promo_trial.sql, ובענף המאמן
--    גם שורת יומן ו-spend_id בתשובה (קוראים ישנים פשוט מתעלמים ממנו) ──
CREATE OR REPLACE FUNCTION spend_tokens(p_amount int, p_label text, p_kind text DEFAULT 'plan')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
  v_bal  int;
  v_id   bigint;
  v_lock text;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'סכום לא תקין'; END IF;

  -- מאמן
  IF EXISTS (SELECT 1 FROM coaches WHERE email = caller) THEN
    UPDATE coach_tokens
       SET balance = balance - p_amount, updated_at = now()
     WHERE coach_email = caller AND balance >= p_amount
    RETURNING balance INTO v_bal;
    IF v_bal IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'insufficient',
        'balance', COALESCE((SELECT balance FROM coach_tokens WHERE coach_email = caller), 0));
    END IF;
    INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
    VALUES (caller, p_amount, p_kind, p_label, v_bal);
    INSERT INTO coach_token_spends (coach_email, amount, kind, label)
    VALUES (caller, p_amount, p_kind, p_label)
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'balance', v_bal, 'actor', 'coach', 'spend_id', v_id);
  END IF;

  -- פרילנסר (ללא שינוי)
  IF EXISTS (SELECT 1 FROM clients
              WHERE email = caller AND client_type = 'freelancer') THEN
    IF NOT freelancer_active(caller) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'expired',
        'balance', COALESCE((SELECT tokens_balance FROM clients WHERE email = caller), 0));
    END IF;
    SELECT promo_lock INTO v_lock FROM clients WHERE email = caller;
    IF v_lock = 'one_plan_one_menu' THEN
      IF COALESCE(p_kind, '') NOT IN ('plan', 'nutrition')
         OR EXISTS (SELECT 1 FROM client_token_spends
                     WHERE client_email = caller AND kind = p_kind AND refunded_at IS NULL) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'promo_limit',
          'balance', COALESCE((SELECT tokens_balance FROM clients WHERE email = caller), 0));
      END IF;
    END IF;
    UPDATE clients
       SET tokens_balance = tokens_balance - p_amount
     WHERE email = caller AND COALESCE(tokens_balance, 0) >= p_amount
    RETURNING tokens_balance INTO v_bal;
    IF v_bal IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'insufficient',
        'balance', COALESCE((SELECT tokens_balance FROM clients WHERE email = caller), 0));
    END IF;
    INSERT INTO client_token_spends (client_email, amount, kind, label)
    VALUES (caller, p_amount, p_kind, p_label)
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'balance', v_bal, 'actor', 'freelancer', 'spend_id', v_id);
  END IF;

  RAISE EXCEPTION 'אין ארנק לחשבון הזה';
END
$fn$;
REVOKE ALL ON FUNCTION spend_tokens(int, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION spend_tokens(int, text, text) TO authenticated;

-- ── החזר על בנייה שנכשלה (coach.html → refundTokens) ──
-- רק ניכוי של הקורא עצמו, שטרם הוחזר, ובתוך 15 דקות. FOR UPDATE: שתי
-- קריאות במקביל על אותו ניכוי — השנייה רואה refunded_at ונדחית.
CREATE OR REPLACE FUNCTION refund_tokens(p_spend_id bigint)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller  text := auth.jwt()->>'email';
  v_amt   int;
  v_label text;
  v_bal   int;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  SELECT amount, label INTO v_amt, v_label FROM coach_token_spends
   WHERE id = p_spend_id AND coach_email = caller AND refunded_at IS NULL
     AND created_at > now() - interval '15 minutes'
   FOR UPDATE;
  IF v_amt IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_refundable');
  END IF;
  UPDATE coach_token_spends SET refunded_at = now() WHERE id = p_spend_id;
  UPDATE coach_tokens SET balance = balance + v_amt, updated_at = now()
   WHERE coach_email = caller
  RETURNING balance INTO v_bal;
  IF v_bal IS NULL THEN RAISE EXCEPTION 'לא נמצא ארנק'; END IF;   -- מבטל גם את הסימון
  -- סכום שלילי = זיכוי (אותה מוסכמה כמו בהיסטוריה בפאנל)
  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (caller, -v_amt, 'refund', 'החזר — ' || COALESCE(v_label, ''), v_bal);
  RETURN jsonb_build_object('ok', true, 'balance', v_bal, 'refunded', v_amt);
END
$fn$;
REVOKE ALL ON FUNCTION refund_tokens(bigint) FROM public, anon;
GRANT EXECUTE ON FUNCTION refund_tokens(bigint) TO authenticated;

-- ── טעינת טוקנים למאמן (admin.html → grantCoachTokens) — בעלים בלבד ──
-- "יתרה + סכום" במסד, בפעולה אחת: לא דורס ניכוי שקרה בין הקריאה לכתיבה.
CREATE OR REPLACE FUNCTION grant_coach_tokens(p_coach text, p_tokens int,
                                              p_kind text DEFAULT 'admin_grant',
                                              p_label text DEFAULT 'מענק טוקנים')
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
  v_bal  int;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF caller <> 'halel1201@gmail.com' THEN RAISE EXCEPTION 'רק בעל הפלטפורמה טוען טוקנים'; END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 OR p_tokens > 1000000 THEN RAISE EXCEPTION 'כמות לא תקינה'; END IF;
  IF NOT EXISTS (SELECT 1 FROM coaches WHERE email = p_coach) THEN RAISE EXCEPTION 'המאמן לא נמצא'; END IF;

  INSERT INTO coach_tokens (coach_email, balance, updated_at)
  VALUES (p_coach, p_tokens, now())
  ON CONFLICT (coach_email) DO UPDATE
    SET balance = coach_tokens.balance + EXCLUDED.balance, updated_at = now()
  RETURNING balance INTO v_bal;

  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (p_coach, -p_tokens, COALESCE(p_kind, 'admin_grant'), p_label, v_bal);
  RETURN v_bal;
END
$fn$;
REVOKE ALL ON FUNCTION grant_coach_tokens(text, int, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION grant_coach_tokens(text, int, text, text) TO authenticated;

-- ── קביעת יתרה ידנית (admin.html → setCoachTokensDirect) — בעלים בלבד ──
CREATE OR REPLACE FUNCTION set_coach_tokens(p_coach text, p_balance int)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
  v_prev int;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF caller <> 'halel1201@gmail.com' THEN RAISE EXCEPTION 'רק בעל הפלטפורמה קובע יתרה'; END IF;
  IF p_balance IS NULL OR p_balance < 0 OR p_balance > 10000000 THEN RAISE EXCEPTION 'יתרה לא תקינה'; END IF;
  IF NOT EXISTS (SELECT 1 FROM coaches WHERE email = p_coach) THEN RAISE EXCEPTION 'המאמן לא נמצא'; END IF;

  SELECT balance INTO v_prev FROM coach_tokens WHERE coach_email = p_coach FOR UPDATE;
  INSERT INTO coach_tokens (coach_email, balance, updated_at)
  VALUES (p_coach, p_balance, now())
  ON CONFLICT (coach_email) DO UPDATE SET balance = EXCLUDED.balance, updated_at = now();

  -- ההפרש מהיתרה האמיתית (חיובי = ירידה), כמו שהדפדפן רשם עד היום
  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (p_coach, COALESCE(v_prev, 0) - p_balance, 'admin_set', 'קביעת יתרה ידנית', p_balance);
  RETURN p_balance;
END
$fn$;
REVOKE ALL ON FUNCTION set_coach_tokens(text, int) FROM public, anon;
GRANT EXECUTE ON FUNCTION set_coach_tokens(text, int) TO authenticated;

-- ── רכישת שעות מאמן אוטומטי (coach.html → buyAutopilotHours) ──
-- חיוב והפעלה באותה טרנזקציה, והמחיר כאן ולא בדפדפן. 10 טוקנים לשעה +
-- 10 עמלת הפעלה — AUTOPILOT_RATE / AUTOPILOT_ACTIVATION ב-coach.html.
-- הארכה: מוסיפים לתוקף הקיים אם עוד בתוקף, אחרת מעכשיו (כמו בדפדפן).
CREATE OR REPLACE FUNCTION buy_autopilot_hours(p_hours int)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller  text := auth.jwt()->>'email';
  c_rate  constant int := 10;
  c_fee   constant int := 10;
  v_cost  int;
  v_bal   int;
  v_until timestamptz;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF p_hours IS NULL OR p_hours < 1 OR p_hours > 720 THEN RAISE EXCEPTION 'מספר שעות לא תקין'; END IF;
  -- כמו requireEdit בפאנל: בכיר, בעל סטודיו או אדמין
  IF NOT caller_is_lead_coach() THEN RAISE EXCEPTION 'רק מאמן בכיר מפעיל מאמן אוטומטי'; END IF;

  v_cost := p_hours * c_rate + c_fee;
  UPDATE coach_tokens
     SET balance = balance - v_cost, updated_at = now()
   WHERE coach_email = caller AND balance >= v_cost
  RETURNING balance INTO v_bal;
  IF v_bal IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient',
      'balance', COALESCE((SELECT balance FROM coach_tokens WHERE coach_email = caller), 0));
  END IF;

  UPDATE coaches
     SET autopilot_active = true,
         autopilot_until  = GREATEST(COALESCE(autopilot_until, now()), now()) + make_interval(hours => p_hours),
         autopilot_plan   = p_hours || 'h'
   WHERE email = caller
  RETURNING autopilot_until INTO v_until;
  IF v_until IS NULL THEN RAISE EXCEPTION 'המאמן לא נמצא'; END IF;   -- מבטל גם את החיוב

  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (caller, v_cost, 'subscription', 'מנוי מאמן אוטומטי — ' || p_hours || ' שעות', v_bal);

  RETURN jsonb_build_object('ok', true, 'balance', v_bal, 'until', v_until, 'cost', v_cost);
END
$fn$;
REVOKE ALL ON FUNCTION buy_autopilot_hours(int) FROM public, anon;
GRANT EXECUTE ON FUNCTION buy_autopilot_hours(int) TO authenticated;

-- ── coach_tokens: רשת ביטחון לפני 02b ──
-- 02b מוחק את מדיניות הכתיבה של המאמן ("coach tokens insert/update own").
-- כדי שאחריה המאמן עדיין יקרא את היתרה שלו והבעלים ימשיך לנהל (כולל
-- הבונוס על הפניה ב-admin.html, שכותב ישירות) — שתי מדיניות מפורשות.
-- אם קיימות כבר מקבילות, זה OR עם אותו תנאי — לא משנה דבר.
DROP POLICY IF EXISTS ct_own_sel ON coach_tokens;
CREATE POLICY ct_own_sel ON coach_tokens FOR SELECT TO authenticated
  USING (coach_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');
DROP POLICY IF EXISTS ct_admin_all ON coach_tokens;
CREATE POLICY ct_admin_all ON coach_tokens FOR ALL TO authenticated
  USING (auth.email() = 'halel1201@gmail.com')
  WITH CHECK (auth.email() = 'halel1201@gmail.com');


-- ══ 8. autopilot_queue: תקרת ניסיונות ══
-- פריט שנכשל חזר לתור כל דקה, לנצח (וכל ניסיון = קריאה ל-Anthropic).
-- הפונקציה autopilot (הגרסה החדשה) סופרת כאן וסוגרת אחרי 5 ניסיונות.
ALTER TABLE autopilot_queue ADD COLUMN IF NOT EXISTS attempts   int NOT NULL DEFAULT 0;
ALTER TABLE autopilot_queue ADD COLUMN IF NOT EXISTS last_error text;


-- ══ בדיקה ══
SELECT
  (SELECT count(*) FROM pg_trigger WHERE tgname IN ('trg_guard_coach_privileged', 'trg_guard_studio_capacity')) AS טריגרים_2,
  (SELECT count(*) FROM pg_policies WHERE tablename = 'coach_deputies'  AND policyname LIKE 'dep_senior_%')   AS מדיניות_סגנים_4,
  (SELECT count(*) FROM pg_policies WHERE tablename = 'client_deputies' AND policyname LIKE 'cldep_senior_%') AS מדיניות_הצמדות_4,
  (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('refund_tokens', 'grant_coach_tokens', 'set_coach_tokens',
                     'buy_autopilot_hours', 'caller_is_lead_coach'))                                         AS פונקציות_חדשות_5;
