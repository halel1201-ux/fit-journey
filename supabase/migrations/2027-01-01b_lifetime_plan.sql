-- המסלול העצמאי: יורד מסלול החודש (m1), נוסף מנוי לכל החיים (life).
-- ב-01/01/2027 אין אף לקוח על m1, לכן הוא נמחק ולא נשמר כמסלול ישן.
-- "לכל החיים" = 36,500 ימים: תאריך סיום רחוק, וכל בדיקות הגישה עובדות כרגיל.
-- חזרה אחורה: freelancer_plan_spec מ-2026-09-09b_freelancer_fixes.sql, ו-request_freelancer מ-2026-10-16_promo_trial.sql.

CREATE OR REPLACE FUNCTION public.freelancer_plan_spec(p_plan text)
 RETURNS TABLE(days integer, tokens integer, label text)
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT t.d, t.tk, t.l FROM (VALUES
    ('m3',      90,  750, 'שלושה חודשים'),
    ('m6',     180, 1500, 'חצי שנה'),
    ('life', 36500, 3000, 'לכל החיים')
  ) AS t(k, d, tk, l)
  WHERE t.k = COALESCE(p_plan, 'm3')
$function$;

-- שינוי יחיד מול הגרסה הקודמת: בקשה חוזרת מעדכנת את המסלול לכל עצמאי,
-- ולא רק למי שנכנס עם קוד הטבה. בלי זה, לקוח של 3 חודשים שמבקש לעבור
-- ל"לכל החיים" היה משלם 500 ₪ ומקבל באישור עוד 3 חודשים.
-- מי שכבר יש לו מנוי לכל החיים לא משתנה.
CREATE OR REPLACE FUNCTION public.request_freelancer(p_name text, p_email text, p_phone text, p_enhancement text DEFAULT NULL::text, p_waiver_version text DEFAULT NULL::text, p_plan text DEFAULT 'm3'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_plan  text := COALESCE(NULLIF(btrim(COALESCE(p_plan, '')), ''), 'm3');
  v_exists boolean;
BEGIN
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'כתובת מייל לא תקינה';
  END IF;
  IF btrim(COALESCE(p_name, '')) = '' THEN RAISE EXCEPTION 'חסר שם'; END IF;
  IF p_waiver_version IS NULL OR btrim(p_waiver_version) = '' THEN
    RAISE EXCEPTION 'לא נחתם התקנון';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM freelancer_plan_spec(v_plan)) THEN
    RAISE EXCEPTION 'המסלול הזה כבר לא נמכר. רענן את הדף ובחר מסלול';
  END IF;
  IF EXISTS (SELECT 1 FROM clients WHERE email = v_email AND freelancer_status IS NOT NULL) THEN
    UPDATE clients
       SET freelancer_plan = v_plan, pending_since = current_date,
           freelancer_status = CASE WHEN freelancer_status = 'expired' THEN 'pending' ELSE freelancer_status END,
           waiver_signed_at = now(), waiver_version = p_waiver_version
     WHERE email = v_email
       AND (access_until IS NULL OR access_until <= current_date + 9000);
    RETURN jsonb_build_object('ok', true, 'status', 'received');
  END IF;
  SELECT EXISTS (SELECT 1 FROM clients WHERE email = v_email) INTO v_exists;
  IF v_exists THEN
    RETURN jsonb_build_object('ok', true, 'status', 'received');
  END IF;
  INSERT INTO clients (email, name, phone, coach_email,
                       coaching_start, coaching_end,
                       freelancer_status, freelancer_plan, pending_since,
                       enhancement_status, waiver_signed_at, waiver_version)
  VALUES (v_email, btrim(p_name), NULLIF(btrim(COALESCE(p_phone, '')), ''),
          'halel1201@gmail.com',
          current_date, current_date - 1,
          'pending', v_plan, current_date,
          NULLIF(btrim(COALESCE(p_enhancement, '')), ''), now(), p_waiver_version);
  RETURN jsonb_build_object('ok', true, 'status', 'received');
END
$function$;
