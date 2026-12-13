-- ═══ 📋 רשימת בדיקות הדם של המאמן — 2026-12-14 ═══
-- לכל מאמן עותק משלו של רשימת הבדיקות. בלי שורה: רשימת ברירת המחדל
-- שבקוד (blood-panel.js). "חזרה לברירת המחדל" מוחקת את השורה.
-- טבלה נפרדת ולא עמודה ב-coaches: co_sel על coaches פתוח לכל מחובר,
-- ומאמן לא אמור לקרוא רשימה של מאמן אחר. כך גם guard_coach_privileged
-- נשאר כמו שהוא. הרצה חוזרת בטוחה.

CREATE TABLE IF NOT EXISTS coach_blood_panels (
  coach_email text PRIMARY KEY,
  panel       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cbp_panel_shape CHECK (
    octet_length(panel::text) <= 20000
    AND CASE WHEN jsonb_typeof(panel) = 'object' AND jsonb_typeof(panel->'sections') = 'array'
             THEN jsonb_array_length(panel->'sections') BETWEEN 1 AND 15
             ELSE false END)
);

ALTER TABLE coach_blood_panels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON coach_blood_panels FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON coach_blood_panels TO authenticated;

-- המאמן: רק השורה שלו. כתיבה רק למי שרשום כמאמן.
DROP POLICY IF EXISTS cbp_own ON coach_blood_panels;
CREATE POLICY cbp_own ON coach_blood_panels FOR ALL TO authenticated
  USING (coach_email = (auth.jwt()->>'email'))
  WITH CHECK (coach_email = (auth.jwt()->>'email')
              AND EXISTS (SELECT 1 FROM coaches co WHERE co.email = (auth.jwt()->>'email')));

-- המתאמן: קורא רק את הרשימה של המאמן שלו (לפי clients.coach_email)
DROP POLICY IF EXISTS cbp_client_sel ON coach_blood_panels;
CREATE POLICY cbp_client_sel ON coach_blood_panels FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM clients c
                 WHERE c.email = (auth.jwt()->>'email')
                   AND c.coach_email = coach_blood_panels.coach_email));

-- סגן פעיל: קורא את הרשימה של הבכיר שלו (לקריאה בלבד)
DROP POLICY IF EXISTS cbp_deputy_sel ON coach_blood_panels;
CREATE POLICY cbp_deputy_sel ON coach_blood_panels FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM coach_deputies d
                 WHERE d.senior_email = coach_blood_panels.coach_email
                   AND d.deputy_email = (auth.jwt()->>'email') AND d.active));

-- בדיקה (קריאה בלבד): 3 מדיניות, RLS פעיל
SELECT (SELECT count(*) FROM pg_policies WHERE tablename = 'coach_blood_panels') AS policies_3,
       (SELECT relrowsecurity FROM pg_class WHERE relname = 'coach_blood_panels') AS rls_on;
