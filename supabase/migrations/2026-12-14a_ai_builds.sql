-- ══ בניות במקביל למאמן: טבלת ai_builds והפעולות שלה ══
--
-- כל בנייה של מאמן (תוכנית אימון / תפריט) היא שורה כאן. השורה תופסת
-- "מקום" כל עוד היא running, והתקרה נאכפת בשרת: 2 מתאמנים שונים במקביל,
-- 5 לפרימיום (premium_until >= היום) או לאדמין. תוכנית + תפריט לאותו
-- מתאמן = מקום אחד.
--
-- למה בשרת ולא בדפדפן: לשונית שנייה, מכשיר שני ואפליקציה + מחשב עוברים
-- כולם דרך start_build, והנעילה למאמן מסדרת אותם אחד אחרי השני.
--
-- החכירה (lease_until) מתארכת בכל קריאת AI (touch_build מתוך ai / ai-b).
-- דף שנסגר מפסיק להאריך, והבנייה נסגרת כ-expired בפעם הבאה ש-start_build
-- או my_builds רצים (סגירה עצלה, בלי cron). החזר אוטומטי רק אם calls_ok = 0:
-- אחרת השרת לא יודע אם המאמן קיבל תוצאה, והחזר עיוור היה בנייה בחינם.
--
-- הניכוי וההחזר רושמים בדיוק כמו spend_tokens / refund_tokens
-- (2026-12-02a_security_additive.sql), כך שהיסטוריית הטוקנים נראית אותו דבר.
-- כתיבה לטבלה רק דרך הפעולות (SECURITY DEFINER). הרצה חוזרת בטוחה.

CREATE TABLE IF NOT EXISTS ai_builds (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_email   text        NOT NULL,
  client_email  text        NOT NULL,
  kind          text        NOT NULL CHECK (kind IN ('plan','nutrition')),
  status        text        NOT NULL DEFAULT 'running'
                CHECK (status IN ('running','ready','applied','failed','expired','discarded')),
  spend_id      bigint,                     -- coach_token_spends.id של הניכוי
  amount        int         NOT NULL,
  started_at    timestamptz NOT NULL DEFAULT now(),
  lease_until   timestamptz NOT NULL,
  calls_ok      int         NOT NULL DEFAULT 0,
  refunded_at   timestamptz,
  result        jsonb,                      -- טיוטה "מוכנה לבדיקה" (ready בלבד)
  note          text,
  finished_at   timestamptz,
  seen_at       timestamptz                 -- expired שכבר דווח למאמן (my_builds)
);

-- בנייה אחת רצה לכל מאמן + מתאמן + סוג (גם אם הנעילה תיפרץ אי פעם)
CREATE UNIQUE INDEX IF NOT EXISTS ai_builds_one_running
  ON ai_builds (coach_email, client_email, kind) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS idx_ai_builds_coach_status ON ai_builds (coach_email, status);

ALTER TABLE ai_builds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS aib_read ON ai_builds;
CREATE POLICY aib_read ON ai_builds FOR SELECT TO authenticated
  USING (coach_email = (auth.jwt()->>'email'));
-- אין מדיניות כתיבה: כתיבה רק דרך הפעולות למטה
REVOKE ALL ON ai_builds FROM anon, authenticated;
GRANT SELECT ON ai_builds TO authenticated;


-- ── עזר פנימי: החזר הטוקנים של בנייה אחת ──
-- משותף ל-finish_build('failed') ולסגירת בניות שפגו. בלי חלון 15 הדקות
-- של refund_tokens: הבנייה עצמה מוכיחה שהניכוי שייך לה.
-- הסימון ב-coach_token_spends הוא המקור היחיד ל"כבר הוחזר": ניכוי שהוחזר
-- דרך refund_tokens לא יוחזר כאן שוב, ולהפך.
CREATE OR REPLACE FUNCTION ai_builds_refund(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  b        ai_builds%ROWTYPE;
  v_label  text;
  v_was    timestamptz;
  v_bal    int;
BEGIN
  SELECT * INTO b FROM ai_builds WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR b.refunded_at IS NOT NULL THEN
    RETURN jsonb_build_object('refunded', 0);
  END IF;

  SELECT label, refunded_at INTO v_label, v_was FROM coach_token_spends
   WHERE id = b.spend_id AND coach_email = b.coach_email
   FOR UPDATE;
  IF NOT FOUND OR v_was IS NOT NULL THEN
    -- אין מה להחזיר (כבר הוחזר בדרך אחרת): רק מסמנים שהבנייה סגורה להחזר
    UPDATE ai_builds SET refunded_at = now() WHERE id = p_id;
    RETURN jsonb_build_object('refunded', 0);
  END IF;

  UPDATE coach_tokens SET balance = balance + b.amount, updated_at = now()
   WHERE coach_email = b.coach_email
  RETURNING balance INTO v_bal;
  IF v_bal IS NULL THEN
    -- אין ארנק: לא מסמנים כלום. בלי חריגה, כדי ש-my_builds לא ייתקע בגלל שורה אחת
    RETURN jsonb_build_object('refunded', 0);
  END IF;

  UPDATE coach_token_spends SET refunded_at = now() WHERE id = b.spend_id;
  UPDATE ai_builds SET refunded_at = now() WHERE id = p_id;
  -- סכום שלילי = זיכוי (אותה מוסכמה כמו refund_tokens)
  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (b.coach_email, -b.amount, 'refund', 'החזר — ' || COALESCE(v_label, ''), v_bal);
  RETURN jsonb_build_object('refunded', b.amount, 'balance', v_bal);
END
$fn$;
REVOKE ALL ON FUNCTION ai_builds_refund(uuid) FROM public, anon, authenticated;


-- ── עזר פנימי: סגירת בניות שהחכירה שלהן פגה ──
-- אחת לשתי הקריאות (start_build, my_builds), שתיהן מחזיקות את הנעילה למאמן.
-- FOR UPDATE: touch_build שמאריך באותו רגע מנצח, והשורה נשארת running.
CREATE OR REPLACE FUNCTION ai_builds_expire(p_coach text)
RETURNS void
LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT id, calls_ok FROM ai_builds
     WHERE coach_email = p_coach AND status = 'running' AND lease_until < now()
     FOR UPDATE
  LOOP
    UPDATE ai_builds SET status = 'expired', finished_at = now() WHERE id = r.id;
    -- אף קריאת AI לא הצליחה → המאמן לא קיבל כלום → מחזירים
    IF r.calls_ok = 0 THEN
      PERFORM ai_builds_refund(r.id);
    END IF;
  END LOOP;
END
$fn$;
REVOKE ALL ON FUNCTION ai_builds_expire(text) FROM public, anon, authenticated;


-- ── start_build: תפיסת מקום + ניכוי, בטרנזקציה אחת ──
-- סדר: נעילה → סגירת פגות → גישה → כפילות → תקרה → ניכוי → שורה.
-- הניכוי אחרון: בנייה שנדחתה לא מורידה אף טוקן.
CREATE OR REPLACE FUNCTION start_build(p_client text, p_kind text, p_label text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller   text := auth.jwt()->>'email';
  v_amt    int;
  v_limit  int;
  v_active int;
  v_here   boolean;
  v_bal    int;
  v_spend  bigint;
  v_id     uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  -- המחיר נקבע כאן ולא בדפדפן
  v_amt := CASE p_kind WHEN 'plan' THEN 100 WHEN 'nutrition' THEN 150 END;
  IF v_amt IS NULL THEN RAISE EXCEPTION 'סוג בנייה לא תקין'; END IF;

  -- נעילה למאמן: שתי לשוניות או שני מכשירים עוברים כאן אחד אחרי השני,
  -- ולכן הספירה והניכוי למטה לא יכולים לעקוף את התקרה
  PERFORM pg_advisory_xact_lock(hashtext(caller));

  -- סגירת running שהחכירה שלהן פגה (lease_until < now()), עם החזר כש-calls_ok = 0
  PERFORM ai_builds_expire(caller);

  v_limit := CASE WHEN caller = 'halel1201@gmail.com'
                    OR EXISTS (SELECT 1 FROM coaches
                                WHERE email = caller AND premium_until >= current_date)
                  THEN 5 ELSE 2 END;
  SELECT count(DISTINCT client_email) INTO v_active
    FROM ai_builds WHERE coach_email = caller AND status = 'running';

  -- גישה: מאמן, ולמתאמן הזה יש לו גישה לפי אותם תנאים כמו מדיניות clients
  -- (אדמין, המאמן שלו, סגן, מאמן פעיל בסטודיו)
  IF NOT EXISTS (SELECT 1 FROM coaches WHERE email = caller)
     OR NOT (
          EXISTS (SELECT 1 FROM clients c
                   WHERE c.email = p_client
                     AND (caller = 'halel1201@gmail.com'
                          OR c.coach_email = caller
                          OR (c.studio_owner_email IS NOT NULL
                              AND EXISTS (SELECT 1 FROM studio_coaches sc
                                           WHERE sc.studio_owner_email = c.studio_owner_email
                                             AND sc.coach_email = caller
                                             AND sc.status = 'active'))))
          OR is_deputy_client(p_client))
  THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden',
                              'limit', v_limit, 'active', v_active);
  END IF;

  -- אותו סוג לאותו מתאמן כבר נבנה
  IF EXISTS (SELECT 1 FROM ai_builds
              WHERE coach_email = caller AND client_email = p_client
                AND kind = p_kind AND status = 'running') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'duplicate',
                              'limit', v_limit, 'active', v_active);
  END IF;

  -- תקרה: מתאמן שכבר תופס מקום (הסוג השני רץ) לא נספר שוב
  v_here := EXISTS (SELECT 1 FROM ai_builds
                     WHERE coach_email = caller AND client_email = p_client
                       AND status = 'running');
  IF NOT v_here AND v_active >= v_limit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'busy',
                              'limit', v_limit, 'active', v_active);
  END IF;

  -- ניכוי: אותו קוד כמו ענף המאמן ב-spend_tokens
  UPDATE coach_tokens
     SET balance = balance - v_amt, updated_at = now()
   WHERE coach_email = caller AND balance >= v_amt
  RETURNING balance INTO v_bal;
  IF v_bal IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient',
      'limit', v_limit, 'active', v_active,
      'balance', COALESCE((SELECT balance FROM coach_tokens WHERE coach_email = caller), 0));
  END IF;
  INSERT INTO token_usage (coach_email, amount, kind, label, balance_after)
  VALUES (caller, v_amt, p_kind, p_label, v_bal);
  INSERT INTO coach_token_spends (coach_email, amount, kind, label)
  VALUES (caller, v_amt, p_kind, p_label)
  RETURNING id INTO v_spend;

  INSERT INTO ai_builds (coach_email, client_email, kind, spend_id, amount, lease_until)
  VALUES (caller, p_client, p_kind, v_spend, v_amt, now() + interval '240 seconds')
  RETURNING id INTO v_id;

  -- active כולל את הבנייה הזו (לפס "בניות 2/5")
  RETURN jsonb_build_object('ok', true, 'build_id', v_id, 'balance', v_bal,
    'limit', v_limit, 'active', v_active + CASE WHEN v_here THEN 0 ELSE 1 END);
END
$fn$;
REVOKE ALL ON FUNCTION start_build(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION start_build(text, text, text) TO authenticated;


-- ── touch_build: הארכת החכירה (ai / ai-b, עם ה-JWT של המאמן) ──
-- רק running של הקורא, שהחכירה שלו עוד בתוקף (דף שחזר מהשהיה מקבל false
-- ו-409, גם אם עוד אף אחד לא סגר את השורה), ועד 25 דקות מההתחלה.
CREATE OR REPLACE FUNCTION touch_build(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
BEGIN
  IF caller IS NULL THEN RETURN false; END IF;
  UPDATE ai_builds SET lease_until = now() + interval '240 seconds'
   WHERE id = p_id AND coach_email = caller AND status = 'running'
     AND lease_until >= now()
     AND started_at > now() - interval '25 minutes';
  RETURN FOUND;
END
$fn$;
REVOKE ALL ON FUNCTION touch_build(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION touch_build(uuid) TO authenticated;


-- ── mark_build_call_ok: עוד קריאת AI שהצליחה (קובע אם יש החזר אוטומטי בפקיעה) ──
CREATE OR REPLACE FUNCTION mark_build_call_ok(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
BEGIN
  UPDATE ai_builds SET calls_ok = calls_ok + 1
   WHERE id = p_id AND coach_email = caller AND status = 'running';
END
$fn$;
REVOKE ALL ON FUNCTION mark_build_call_ok(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION mark_build_call_ok(uuid) TO authenticated;


-- ── finish_build: סיום מהדפדפן ──
-- ready: טיוטה נשמרת ב-result (חדשה מחליפה ישנה לאותו מתאמן וסוג).
-- applied: נשמר אצל המתאמן, result מתנקה. failed: result מתנקה והטוקנים חוזרים.
-- פתוחה לסיום = running, או expired שעוד לא הוחזר (נסגר עצלות בזמן שהדף
-- עוד עבד; התוצאה לא תלויה בשאלה אם מישהו כבר הספיק לסגור אותה).
-- FOR UPDATE: שתי קריאות failed במקביל — השנייה רואה סטטוס סגור ונדחית.
CREATE OR REPLACE FUNCTION finish_build(p_id uuid, p_outcome text,
                                        p_result jsonb DEFAULT NULL,
                                        p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
  b      ai_builds%ROWTYPE;
  v_ref  jsonb;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('ready','applied','failed') THEN
    RAISE EXCEPTION 'סיום לא תקין';
  END IF;
  IF p_outcome = 'ready' AND p_result IS NULL THEN
    RAISE EXCEPTION 'טיוטה בלי תוצאה';
  END IF;

  -- אותה נעילה למאמן כמו start_build / my_builds, לפני נעילת השורה: בלעדיה
  -- my_builds (ארנק ואז שורות expired) ו-failed כאן (שורה ואז ארנק) יכולים
  -- לחסום זה את זה, ושתי טיוטות ready לאותו מתאמן וסוג יכולות לעבור יחד
  PERFORM pg_advisory_xact_lock(hashtext(caller));

  SELECT * INTO b FROM ai_builds WHERE id = p_id AND coach_email = caller FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF NOT (b.status = 'running' OR (b.status = 'expired' AND b.refunded_at IS NULL)) THEN
    -- הדף חי ויודע על הבנייה: לא מדווחים עליה שוב כ"נקטעה" בטעינה הבאה
    IF b.status = 'expired' THEN
      UPDATE ai_builds SET seen_at = COALESCE(seen_at, now()) WHERE id = p_id;
    END IF;
    RETURN jsonb_build_object('ok', false, 'reason', 'closed', 'status', b.status,
                              'already_refunded', b.refunded_at IS NOT NULL);
  END IF;

  IF p_outcome = 'failed' THEN
    UPDATE ai_builds
       SET status = 'failed', finished_at = now(), result = NULL,
           note = COALESCE(left(p_note, 2000), note)
     WHERE id = p_id;
    v_ref := ai_builds_refund(p_id);
    RETURN jsonb_build_object('ok', true, 'status', 'failed') || v_ref;
  END IF;

  IF p_outcome = 'ready' THEN
    -- טיוטה אחת לכל מתאמן וסוג
    UPDATE ai_builds SET status = 'discarded', result = NULL
     WHERE coach_email = caller AND client_email = b.client_email
       AND kind = b.kind AND status = 'ready' AND id <> p_id;
  END IF;

  UPDATE ai_builds
     SET status = p_outcome, finished_at = now(),
         result = CASE WHEN p_outcome = 'ready' THEN p_result END,
         note = COALESCE(left(p_note, 2000), note)
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', p_outcome);
END
$fn$;
REVOKE ALL ON FUNCTION finish_build(uuid, text, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION finish_build(uuid, text, jsonb, text) TO authenticated;


-- ── resolve_build: סגירת טיוטה (נטענה לעורך / נזרקה) ──
CREATE OR REPLACE FUNCTION resolve_build(p_id uuid, p_outcome text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller   text := auth.jwt()->>'email';
  v_status text;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('applied','discarded') THEN
    RAISE EXCEPTION 'סגירה לא תקינה';
  END IF;

  UPDATE ai_builds SET status = p_outcome, result = NULL
   WHERE id = p_id AND coach_email = caller AND status = 'ready';
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'status', p_outcome);
  END IF;

  SELECT status INTO v_status FROM ai_builds WHERE id = p_id AND coach_email = caller;
  RETURN jsonb_build_object('ok', false,
    'reason', CASE WHEN v_status IS NULL THEN 'not_found' ELSE 'not_ready' END,
    'status', v_status);
END
$fn$;
REVOKE ALL ON FUNCTION resolve_build(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION resolve_build(uuid, text) TO authenticated;


-- ── my_builds: טעינת הדף והפס ──
-- סוגר עצלות (פגות → expired, טיוטות מעל 7 ימים → discarded) ומחזיר
-- running + ready, ועוד expired שעוד לא דווחו. ה-expired מסומנים seen_at
-- כאן, כך שכל בנייה שנקטעה מדווחת פעם אחת.
CREATE OR REPLACE FUNCTION my_builds()
RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  caller text := auth.jwt()->>'email';
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'לא מזוהה'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext(caller));
  PERFORM ai_builds_expire(caller);

  UPDATE ai_builds SET status = 'discarded', result = NULL
   WHERE coach_email = caller AND status = 'ready'
     AND COALESCE(finished_at, started_at) < now() - interval '7 days';

  RETURN QUERY
  WITH seen AS (
    UPDATE ai_builds SET seen_at = now()
     WHERE coach_email = caller AND status = 'expired' AND seen_at IS NULL
    RETURNING *
  ), mine AS (
    SELECT * FROM ai_builds
     WHERE coach_email = caller AND status IN ('running','ready')
    UNION ALL
    SELECT * FROM seen
  )
  SELECT jsonb_build_object(
           'id',           m.id,
           'client_email', m.client_email,
           'kind',         m.kind,
           'status',       m.status,
           'started_at',   m.started_at,
           'finished_at',  m.finished_at,
           'result',       m.result,
           'note',         m.note,
           'refunded',     m.refunded_at IS NOT NULL)
    FROM mine m
   ORDER BY m.started_at;
END
$fn$;
REVOKE ALL ON FUNCTION my_builds() FROM public, anon;
GRANT EXECUTE ON FUNCTION my_builds() TO authenticated;


-- בדיקה — צפוי: functions_ok=6, rls_on=true, anon_can_call=false,
-- browser_can_call=true, helpers_open=false, browser_can_write=false
SELECT
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
      AND p.proname IN ('start_build','touch_build','mark_build_call_ok',
                        'finish_build','resolve_build','my_builds'))           AS functions_ok,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_builds'::regclass) AS rls_on,
  (has_function_privilege('anon', 'public.start_build(text,text,text)', 'EXECUTE')
   OR has_function_privilege('anon', 'public.touch_build(uuid)', 'EXECUTE')
   OR has_function_privilege('anon', 'public.mark_build_call_ok(uuid)', 'EXECUTE')
   OR has_function_privilege('anon', 'public.finish_build(uuid,text,jsonb,text)', 'EXECUTE')
   OR has_function_privilege('anon', 'public.resolve_build(uuid,text)', 'EXECUTE')
   OR has_function_privilege('anon', 'public.my_builds()', 'EXECUTE'))         AS anon_can_call,
  (has_function_privilege('authenticated', 'public.start_build(text,text,text)', 'EXECUTE')
   AND has_function_privilege('authenticated', 'public.touch_build(uuid)', 'EXECUTE')
   AND has_function_privilege('authenticated', 'public.mark_build_call_ok(uuid)', 'EXECUTE')
   AND has_function_privilege('authenticated', 'public.finish_build(uuid,text,jsonb,text)', 'EXECUTE')
   AND has_function_privilege('authenticated', 'public.resolve_build(uuid,text)', 'EXECUTE')
   AND has_function_privilege('authenticated', 'public.my_builds()', 'EXECUTE')) AS browser_can_call,
  (has_function_privilege('authenticated', 'public.ai_builds_expire(text)', 'EXECUTE')
   OR has_function_privilege('authenticated', 'public.ai_builds_refund(uuid)', 'EXECUTE')) AS helpers_open,
  (has_table_privilege('authenticated', 'public.ai_builds', 'INSERT')
   OR has_table_privilege('authenticated', 'public.ai_builds', 'UPDATE')
   OR has_table_privilege('authenticated', 'public.ai_builds', 'DELETE'))      AS browser_can_write;
